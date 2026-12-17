import datetime
import functools
import http.server
import json
import pathlib
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
SCREENSHOTS_DIR = ROOT_DIR / "docs" / "screenshots"


class QuietHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server():
    handler = functools.partial(QuietHTTPRequestHandler, directory=str(ROOT_DIR))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def attach_error_listeners(page):
    console_errors = []
    page_errors = []
    dialogs = []

    def on_console(msg):
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_page_error(err):
        page_errors.append(str(err))

    def on_dialog(dialog):
        dialogs.append(f"{dialog.type}: {dialog.message}")
        dialog.dismiss()

    page.on("console", on_console)
    page.on("pageerror", on_page_error)
    page.on("dialog", on_dialog)
    return console_errors, page_errors, dialogs


def assert_no_runtime_errors(console_errors, page_errors, dialogs, context_label):
    assert not dialogs, f"[{context_label}] Native blocking dialog(s) triggered: {dialogs}"
    assert not console_errors, f"[{context_label}] Console error(s): {console_errors}"
    assert not page_errors, f"[{context_label}] Uncaught page error(s): {page_errors}"


def assert_svg_clean(page):
    result = page.evaluate(
        """() => {
            const chart = document.querySelector('#category-chart');
            if (!chart) return { ok: false, reason: '#category-chart missing' };
            const svg = chart.querySelector('svg');
            if (!svg) return { ok: false, reason: 'No <svg> inside #category-chart' };
            const attrs = ['d', 'cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'stroke-dasharray', 'stroke-dashoffset', 'viewBox'];
            for (const el of [svg, ...svg.querySelectorAll('*')]) {
                for (const attr of attrs) {
                    const val = el.getAttribute(attr);
                    if (val !== null && val.includes('NaN')) {
                        return { ok: false, reason: `NaN found in ${el.tagName}[${attr}]=${val}` };
                    }
                }
            }
            return { ok: true };
        }"""
    )
    assert result["ok"], result.get("reason", "SVG check failed")


def assert_responsive_layout(page, viewport_width, label):
    overflow = page.evaluate(
        "() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })"
    )
    assert overflow["scrollWidth"] <= overflow["innerWidth"], (
        f"[{label}] Horizontal overflow: scrollWidth={overflow['scrollWidth']} > innerWidth={overflow['innerWidth']}"
    )

    selectors = [
        "#btn-load-sample",
        "#btn-clear-all",
        "#tx-date",
        "#tx-amount",
        "#tx-submit-btn",
        "#goal-target-amount",
        "#goal-save-btn",
        "#filter-category",
        "#filter-search",
        "#filter-clear-btn",
    ]
    for sel in selectors:
        loc = page.locator(sel).first
        assert loc.is_visible(), f"[{label}] Control {sel} is not visible"
        box = loc.bounding_box()
        assert box is not None and box["width"] > 0 and box["height"] > 0, (
            f"[{label}] Control {sel} has empty bounding box: {box}"
        )
        assert box["x"] >= -1 and (box["x"] + box["width"]) <= viewport_width + 1, (
            f"[{label}] Control {sel} clips outside viewport width {viewport_width}: {box}"
        )

    if page.locator("#transaction-list [data-tx-id]").count() > 0:
        first_row = page.locator("#transaction-list [data-tx-id]").first
        for action in ("edit", "delete"):
            loc = first_row.locator(f"[data-action='{action}']").first
            assert loc.is_visible(), f"[{label}] Row [data-action='{action}'] is not visible"
            box = loc.bounding_box()
            assert box is not None and box["width"] > 0 and box["height"] > 0, (
                f"[{label}] Row [data-action='{action}'] has empty bounding box: {box}"
            )
            assert box["x"] >= -1 and (box["x"] + box["width"]) <= viewport_width + 1, (
                f"[{label}] Row [data-action='{action}'] clips outside viewport width {viewport_width}: {box}"
            )


def add_transaction_via_ui(page, date_str, tx_type, category, amount_str, note_str):
    page.fill("#tx-date", date_str)
    if tx_type == "received":
        page.check("#tx-type-received")
    else:
        page.check("#tx-type-spent")
    page.select_option("#tx-category", category)
    page.fill("#tx-amount", amount_str)
    page.fill("#tx-note", note_str)
    page.click("#tx-submit-btn")


def test_file_protocol(browser):
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    console_errors, page_errors, dialogs = attach_error_listeners(page)
    try:
        file_url = (ROOT_DIR / "index.html").resolve().as_uri()
        page.goto(file_url, wait_until="load")
        page.wait_for_selector("#kpi-balance")
        assert "₹" in page.locator("#kpi-balance").inner_text()
        assert page.locator("#smart-alerts [data-alert-id]").count() >= 2
        assert page.locator("#transaction-list [data-tx-id]").count() > 0
        assert_svg_clean(page)
        assert_no_runtime_errors(console_errors, page_errors, dialogs, "file://")
    finally:
        context.close()


def test_http_e2e(browser, base_url):
    today = datetime.date.today()
    today_str = today.strftime("%Y-%m-%d")
    two_days_ago_str = (today - datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    eight_days_ago_str = (today - datetime.timedelta(days=8)).strftime("%Y-%m-%d")
    ten_days_ahead_str = (today + datetime.timedelta(days=10)).strftime("%Y-%m-%d")

    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    console_errors, page_errors, dialogs = attach_error_listeners(page)

    try:
        page.goto(f"{base_url}/index.html", wait_until="load")
        page.wait_for_selector("#transaction-list [data-tx-id]")

        # Initial sample state assertions
        initial_count = page.locator("#transaction-list [data-tx-id]").count()
        assert initial_count >= 6, f"Expected seeded transactions, got {initial_count}"
        assert "₹" in page.locator("#kpi-balance").inner_text()
        assert page.locator("#smart-alerts [data-alert-id]").count() >= 2
        assert page.locator("#goal-progress-bar").get_attribute("aria-valuenow") is not None
        assert_svg_clean(page)

        # Clear All -> empty state + zero NaN SVG
        page.click("#btn-clear-all")
        assert page.locator("#transaction-list [data-tx-id]").count() == 0
        assert (
            "No transactions yet. Add your first pocket money or expense entry above!"
            in page.locator("#transaction-empty-state").inner_text()
        )
        assert_svg_clean(page)

        # F1: Blank form rejection
        page.fill("#tx-date", "")
        page.fill("#tx-amount", "")
        page.fill("#tx-note", "")
        page.click("#tx-submit-btn")
        assert page.locator("#tx-form-errors").inner_text().strip() != ""
        assert page.locator("#transaction-list [data-tx-id]").count() == 0

        # F1: Negative & zero rejection
        page.fill("#tx-date", today_str)
        page.check("#tx-type-spent")
        page.select_option("#tx-category", "Food & Snacks")
        page.fill("#tx-amount", "-50")
        page.click("#tx-submit-btn")
        assert page.locator("#tx-form-errors").inner_text().strip() != ""
        assert page.locator("#transaction-list [data-tx-id]").count() == 0

        page.fill("#tx-amount", "0")
        page.click("#tx-submit-btn")
        assert page.locator("#tx-form-errors").inner_text().strip() != ""
        assert page.locator("#transaction-list [data-tx-id]").count() == 0

        # F1: Native badInput via keyboard on <input type="number">
        page.fill("#tx-amount", "")
        page.locator("#tx-amount").click()
        page.keyboard.type("e")
        is_bad_input = page.evaluate("() => document.querySelector('#tx-amount').validity.badInput")
        assert is_bad_input is True, "Expected native badInput=true after typing 'e' in number input"
        page.click("#tx-submit-btn")
        amt_err = page.locator("#err-tx-amount").inner_text().strip()
        form_err = page.locator("#tx-form-errors").inner_text().strip()
        assert amt_err != "" or form_err != ""
        assert "required" not in amt_err.lower(), f"badInput should give invalid error, got: {amt_err}"
        assert page.locator("#transaction-list [data-tx-id]").count() == 0
        page.fill("#tx-amount", "")

        # F1: Real DOM -> app.js -> validators.js rejection via type='text' injection
        page.evaluate("() => { document.querySelector('#tx-date').type = 'text'; }")
        page.fill("#tx-date", "2026-02-30")
        page.fill("#tx-amount", "100")
        page.click("#tx-submit-btn")
        assert page.locator("#err-tx-date").inner_text().strip() != "" or page.locator("#tx-form-errors").inner_text().strip() != ""
        assert page.locator("#transaction-list [data-tx-id]").count() == 0
        page.evaluate("() => { document.querySelector('#tx-date').type = 'date'; }")

        page.evaluate("() => { document.querySelector('#tx-amount').type = 'text'; }")
        page.fill("#tx-date", today_str)
        page.fill("#tx-amount", "abc")
        page.click("#tx-submit-btn")
        assert page.locator("#err-tx-amount").inner_text().strip() != "" or page.locator("#tx-form-errors").inner_text().strip() != ""
        assert page.locator("#transaction-list [data-tx-id]").count() == 0
        page.evaluate("() => { document.querySelector('#tx-amount').type = 'number'; }")

        # F1 + F2: Add valid entries and verify newest-first + 7-day "This week" boundary
        add_transaction_via_ui(page, today_str, "received", "Pocket Money", "1500", "Monthly pocket money")
        add_transaction_via_ui(page, two_days_ago_str, "spent", "Food & Snacks", "250", "Canteen lunch")
        add_transaction_via_ui(page, today_str, "spent", "Travel", "150", "Bus pass")
        add_transaction_via_ui(page, eight_days_ago_str, "spent", "Books & Stationery", "400", "Notebook set")

        rows = page.locator("#transaction-list [data-tx-id]")
        assert rows.count() == 4
        row_texts = [rows.nth(i).inner_text() for i in range(4)]
        assert "Bus pass" in row_texts[0]
        assert "Monthly pocket money" in row_texts[1]
        assert "Canteen lunch" in row_texts[2]
        assert "Notebook set" in row_texts[3]

        assert "₹1,500" in page.locator("#kpi-received").inner_text()
        assert "₹800" in page.locator("#kpi-spent").inner_text()
        assert "₹700" in page.locator("#kpi-balance").inner_text()
        assert "₹1,500" in page.locator("#kpi-week-received").inner_text()
        assert "₹400" in page.locator("#kpi-week-spent").inner_text()

        # F2: Persistence across reload and fresh page in same browser context
        page.reload(wait_until="load")
        assert page.locator("#transaction-list [data-tx-id]").count() == 4
        assert "Bus pass" in page.locator("#transaction-list [data-tx-id]").nth(0).inner_text()
        assert "₹700" in page.locator("#kpi-balance").inner_text()

        second_page = context.new_page()
        second_page.goto(f"{base_url}/index.html", wait_until="load")
        assert second_page.locator("#transaction-list [data-tx-id]").count() == 4
        assert "₹700" in second_page.locator("#kpi-balance").inner_text()
        second_page.close()

        # F3: Edit preserving createdAt and switching type/category
        canteen_row = page.locator("#transaction-list [data-tx-id]", has_text="Canteen lunch").first
        canteen_id = canteen_row.get_attribute("data-tx-id")
        before_created_at = page.evaluate(
            """(id) => {
                const list = JSON.parse(localStorage.getItem('moneywise.transactions.v1') || '[]');
                const found = list.find((t) => t.id === id);
                return found ? found.createdAt : null;
            }""",
            canteen_id,
        )
        assert before_created_at is not None

        canteen_row.locator("[data-action='edit']").click()
        assert page.locator("#tx-editing-id").input_value() == canteen_id
        assert page.locator("#tx-submit-btn").inner_text().strip() == "Save Changes"
        assert page.locator("#tx-cancel-edit-btn").is_visible()

        page.check("#tx-type-received")
        page.select_option("#tx-category", "Gift / Cashback")
        page.fill("#tx-amount", "300")
        page.fill("#tx-note", "Birthday cashback")
        page.click("#tx-submit-btn")

        assert page.locator("#tx-editing-id").input_value() == ""
        assert page.locator("#tx-submit-btn").inner_text().strip() == "Add Transaction"
        assert not page.locator("#tx-cancel-edit-btn").is_visible()
        assert "₹1,800" in page.locator("#kpi-received").inner_text()
        assert "₹550" in page.locator("#kpi-spent").inner_text()
        assert "₹1,250" in page.locator("#kpi-balance").inner_text()

        after_created_at = page.evaluate(
            """(id) => {
                const list = JSON.parse(localStorage.getItem('moneywise.transactions.v1') || '[]');
                const found = list.find((t) => t.id === id);
                return found ? found.createdAt : null;
            }""",
            canteen_id,
        )
        assert after_created_at == before_created_at, "Editing must preserve createdAt"

        # F3: Delete the currently edited item -> exits edit mode immediately & updates dashboard
        bus_row = page.locator("#transaction-list [data-tx-id]", has_text="Bus pass").first
        bus_row.locator("[data-action='edit']").click()
        assert page.locator("#tx-editing-id").input_value() != ""
        assert page.locator("#tx-cancel-edit-btn").is_visible()

        bus_row.locator("[data-action='delete']").click()
        assert page.locator("#transaction-list [data-tx-id]", has_text="Bus pass").count() == 0
        assert page.locator("#tx-editing-id").input_value() == ""
        assert not page.locator("#tx-cancel-edit-btn").is_visible()
        assert "₹400" in page.locator("#kpi-spent").inner_text()
        assert "₹1,400" in page.locator("#kpi-balance").inner_text()

        page.reload(wait_until="load")
        assert page.locator("#transaction-list [data-tx-id]").count() == 3
        assert "₹1,400" in page.locator("#kpi-balance").inner_text()

        # Verify Clear All persists across reload without re-seeding
        page.click("#btn-clear-all")
        page.reload(wait_until="load")
        assert page.locator("#transaction-list [data-tx-id]").count() == 0

        # Restore sample data for F4/F5/F6 & clean screenshots
        page.click("#btn-load-sample")
        sample_count = page.locator("#transaction-list [data-tx-id]").count()
        assert sample_count >= 6

        # F4: Filtering, inverted date range, search & Clear Filters
        baseline_balance = page.locator("#kpi-balance").inner_text()
        page.select_option("#filter-type", "spent")
        spent_filtered = page.locator("#transaction-list [data-tx-id]").count()
        assert 0 < spent_filtered < sample_count
        assert page.locator("#kpi-balance").inner_text() == baseline_balance

        page.select_option("#filter-category", "Food & Snacks")
        food_filtered = page.locator("#transaction-list [data-tx-id]").count()
        assert 0 < food_filtered <= spent_filtered

        page.click("#filter-clear-btn")
        assert page.locator("#transaction-list [data-tx-id]").count() == sample_count

        page.fill("#filter-search", "food")
        assert 0 < page.locator("#transaction-list [data-tx-id]").count() <= sample_count
        page.click("#filter-clear-btn")

        page.fill("#filter-date-from", "2026-12-20")
        page.fill("#filter-date-to", "2026-12-10")
        assert page.locator("#transaction-list [data-tx-id]").count() == 0
        assert (
            "Start date is after end date — adjust your date range or clear filters."
            in page.locator("#transaction-empty-state").inner_text()
        )
        page.click("#filter-clear-btn")
        assert page.locator("#transaction-list [data-tx-id]").count() == sample_count

        # F5 + F6: Goal update, SVG chart & smart alerts recomputation
        page.fill("#goal-title", "Exam Prep Tablet")
        page.fill("#goal-target-amount", "4000")
        page.fill("#goal-target-date", ten_days_ahead_str)
        page.click("#goal-save-btn")

        goal_alert = page.locator("#smart-alerts [data-alert-id='goal-pace']").inner_text()
        assert "10 days" in goal_alert
        assert "₹" in goal_alert
        assert page.locator("#goal-progress-bar").get_attribute("aria-valuenow") is not None
        assert "%" in page.locator("#goal-progress-text").inner_text()

        # Invalid goal rejected without wiping goal
        page.fill("#goal-target-amount", "-100")
        page.click("#goal-save-btn")
        assert page.locator("#goal-form-errors").inner_text().strip() != ""

        # Large expense updates F6 category share & balance health alerts immediately
        add_transaction_via_ui(page, today_str, "spent", "Entertainment", "5000", "Concert & fest passes")
        cat_alert = page.locator("#smart-alerts [data-alert-id='category-share']").inner_text()
        weekly_alert = page.locator("#smart-alerts [data-alert-id='weekly-pace']").inner_text()
        assert "Entertainment" in cat_alert
        assert "negative" in weekly_alert.lower()
        assert_svg_clean(page)

        # Reset to clean sample data & capture clean screenshots + verify responsive layouts
        page.click("#btn-load-sample")
        page.wait_for_selector("#transaction-list [data-tx-id]")
        SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)

        page.set_viewport_size({"width": 1280, "height": 800})
        assert_responsive_layout(page, 1280, "desktop-clean")
        page.screenshot(path=str(SCREENSHOTS_DIR / "desktop.png"), full_page=True)

        page.set_viewport_size({"width": 360, "height": 780})
        assert_responsive_layout(page, 360, "mobile-clean")
        page.screenshot(path=str(SCREENSHOTS_DIR / "mobile.png"), full_page=True)

        # Long-note stress test on both mobile (360x780) and desktop (1280x800)
        long_note = "GroupStudySnacksAndMetroFareForIAIB2026HackathonPreparationSession_" + ("X" * 54)
        add_transaction_via_ui(page, today_str, "spent", "Food & Snacks", "195.50", long_note)
        assert_responsive_layout(page, 360, "mobile-long-note")

        page.set_viewport_size({"width": 1280, "height": 800})
        assert_responsive_layout(page, 1280, "desktop-long-note")

        assert_no_runtime_errors(console_errors, page_errors, dialogs, "http")
    finally:
        context.close()


def main():
    server, port = start_static_server()
    base_url = f"http://127.0.0.1:{port}"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            try:
                test_file_protocol(browser)
                test_http_e2e(browser, base_url)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()

    print("All Playwright E2E, file://, F1-F6, and responsive screenshot checks passed.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"E2E verification failed: {exc}", file=sys.stderr)
        sys.exit(1)
