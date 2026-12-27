import argparse
import os
import uuid
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description="Exercise Twiggy in fresh browser contexts.")
parser.add_argument("url", nargs="?", default="http://127.0.0.1:8000")
args = parser.parse_args()
expect.set_options(timeout=20_000)

with sync_playwright() as pw:
    options = (
        {"executable_path": os.environ["CHROMIUM"]} if os.getenv("CHROMIUM") else {}
    )
    browser = pw.chromium.launch(**options)
    for width in (1366, 390, 768, 320):
        page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
        page.set_default_timeout(25000)
        errors = []
        page.on("pageerror", lambda error: errors.append(error))
        page.goto(args.url)
        page.get_by_role("button", name="Browse restaurants", exact=True).wait_for()
        expect(page.locator(".hero-embers")).to_have_count(0)
        page.get_by_role("button", name="Browse restaurants", exact=True).click()
        page.get_by_label("Delivery city").select_option("Chennai")
        page.locator(".restaurant-card").first.click()
        expect(page.get_by_role("heading", name="Full menu")).to_be_visible()
        page.get_by_role("button", name="Twiggy Genie home").click()
        page.get_by_label("Delivery city").select_option("Bengaluru")
        page.get_by_role("button", name="Sign in", exact=True).click()
        expect(page.get_by_role("combobox", name="Diet", exact=True)).to_have_count(0)
        page.evaluate(
            "Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))"
        )
        page.screenshot(path=f"/tmp/hero{width}.png") if os.getenv(
            "CHROMIUM"
        ) == "/tmp/chromium" else None
        assert page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth"
        )
        page.get_by_role("button", name="New to Twiggy? Create an account").click()
        expect(page.get_by_role("combobox", name="Diet", exact=True)).to_have_count(0)
        page.get_by_label("Full name").fill("Test User")
        page.get_by_label("Email").fill(f"{uuid.uuid4()}@example.org")
        password = uuid.uuid4().hex
        page.get_by_label("Password", exact=True).fill(password)
        page.get_by_label("Repeat password").fill(password)
        page.get_by_role("button", name="Create account").click()
        page.get_by_text("Continue to preferences").click()
        expect(page.get_by_role("combobox", name="Diet", exact=True)).to_be_visible()
        page.get_by_role("button", name="Save preferences").click()
        page.get_by_label("Ask Genie").fill("Order something spicy under ₹300")
        page.get_by_role("button", name="Send", exact=True).click()
        page.get_by_text("Yes, place order").click()
        expect(
            page.locator("article").get_by_text("Order placed. Track it in Orders.")
        ).to_be_visible()
        page.get_by_role("button", name="Orders", exact=True).click()
        page.get_by_text("Cancel order").click()
        expect(page.get_by_text("CANCELLED")).to_be_visible()
        page.get_by_role("button", name="Explore", exact=True).click()
        page.locator(".restaurant-card").first.click()
        expect(page.get_by_role("heading", name="Full menu")).to_be_visible()
        page.locator(".menu-list button.add:enabled").first.click()
        expect(page.get_by_text("Review order")).to_be_visible()
        page.keyboard.press("Escape")
        page.get_by_label("Delivery city").select_option("Pune")
        page.get_by_role("button", name="Clear cart and switch").click()
        expect(page.get_by_label("Delivery city")).to_have_value("Pune")
        expect(page.get_by_role("heading", name="Explore restaurants")).to_be_visible()
        assert not errors, f"Unhandled UI errors at {width}px: {errors}"
        print(width, "passed")
        page.close()
    browser.close()
