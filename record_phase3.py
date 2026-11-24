"""Record walkthrough Phase 3 (Fleet, Shops, Gallery, Reports, Control Panel, Settings, Bin).

Run on your own machine, where you are signed in to a real workspace and the app
has data in it:

    npm install
    pip install playwright
    playwright install chromium
    npm run dev                      # http://localhost:8080 (vite.config.ts)
    python record_phase3.py

Selectors below were checked against the current source, not the older labels
("Damage/Maintenance/Parts/Receipts" tabs, "Agents" tab, "Export" on /reports and
"Vehicles"/"Media" bin tabs no longer exist in this codebase). Steps degrade
gracefully: anything missing is reported and skipped so the recording continues.

Safety: never opens /dev-admin or /owner/*, and never submits a mutation. The
shift-handover text is typed for the camera and then cleared without submitting;
"Restore" buttons in the Bin are only hovered, never clicked.

Env overrides:
    WALKTHROUGH_BASE_URL   default http://localhost:8080
    WALKTHROUGH_OUT        default ./walkthrough_recordings
"""

from __future__ import annotations

import asyncio
import os
import re
from pathlib import Path

from playwright.async_api import Locator, Page, async_playwright

BASE_URL = os.environ.get("WALKTHROUGH_BASE_URL", "http://localhost:8080")
OUTPUT_DIR = Path(os.environ.get("WALKTHROUGH_OUT", "walkthrough_recordings"))

PAUSE = 1600  # ms held after each interaction so the step reads on camera


async def beat(page: Page, ms: int = PAUSE) -> None:
    await page.wait_for_timeout(ms)


async def click_button(page: Page, label: str, *, exact: bool = False) -> bool:
    """Click a button whose accessible name contains `label` (counts included)."""
    pattern = re.compile(rf"^{re.escape(label)}$" if exact else re.escape(label))
    button = page.get_by_role("button", name=pattern).first
    try:
        await button.wait_for(state="visible", timeout=6000)
        await button.click()
        return True
    except Exception:
        print(f"  skip: no button matching {label!r}")
        return False


async def visit(page: Page, path: str) -> None:
    print(f"→ {path}")
    await page.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded")
    await beat(page, 2200)


async def wait_for_session(page: Page) -> None:
    """Wait until the app shell is up; gives you time to sign in by hand."""
    try:
        await page.get_by_role("navigation").first.wait_for(state="visible", timeout=180_000)
    except Exception:
        print("  warning: app shell not detected — continuing anyway")


async def fleet(page: Page) -> None:
    await visit(page, "/fleet")

    print("  tabs: Trucks ↔ Trailers")
    await click_button(page, "Trailers")
    await beat(page, 2000)
    await click_button(page, "Trucks")
    await beat(page)

    print("  search: WT-101")
    search = page.get_by_label("Search fleet vehicles")
    try:
        await search.fill("WT-101")
        await beat(page, 2200)
    except Exception:
        print("  skip: fleet search input not found")

    print("  status filter (All statuses → first status → All statuses)")
    try:
        status = page.get_by_role("combobox").filter(has_text=re.compile("Status|All statuses")).first
        await status.click()
        await beat(page)
        options = page.get_by_role("option")
        if await options.count() > 1:
            await options.nth(1).click()
            await beat(page, 2200)
            await status.click()
            await beat(page, 800)
            await page.get_by_role("option", name="All statuses").click()
            await beat(page)
    except Exception:
        print("  skip: status filter not found")

    print("  open the unit's company panel (unit overview)")
    try:
        await search.fill("")
        await beat(page, 800)
        await page.locator("tbody tr button").first.click()
        await beat(page, 2600)
    except Exception:
        print("  skip: no company/unit link in the fleet table")


async def shops(page: Page) -> None:
    await visit(page, "/shops")

    print("  directory search")
    try:
        await page.get_by_placeholder("Search shops, contacts, services, notes…").fill("Freightliner")
        await beat(page, 2200)
        await page.get_by_placeholder("Search shops, contacts, services, notes…").fill("")
        await beat(page, 1200)
    except Exception:
        print("  skip: shop search not found")

    print("  Add Shop modal (onboarding fields) — dismissed without saving")
    if await click_button(page, "Add Shop"):
        await beat(page, 3200)  # hold on the onboarding fields
        await page.keyboard.press("Escape")
        await beat(page)


async def gallery(page: Page) -> None:
    await visit(page, "/gallery")

    print("  category tabs")
    for label in ("Images", "Videos", "Files/PDFs", "All"):
        if await click_button(page, label):
            await beat(page, 1800)

    print("  open the first asset in the lightbox")
    try:
        tile = page.locator("section button:has(img), section button:has(video)").first
        await tile.wait_for(state="visible", timeout=6000)
        await tile.click()
        await beat(page, 2800)
        await page.keyboard.press("Escape")
        await beat(page, 1200)
    except Exception:
        print("  skip: no media tiles to open")


async def reports(page: Page) -> None:
    await visit(page, "/reports")

    print("  date range picker")
    for label in ("Last 3 months", "Last month", "Custom", "This month"):
        if await click_button(page, label, exact=True):
            await beat(page, 2200)

    print("  export menu lives on /cases (Reports has no export dialog)")
    await visit(page, "/cases")
    if await click_button(page, "Export"):
        await beat(page, 2600)
        await page.keyboard.press("Escape")
        await beat(page, 1200)


async def control_panel(page: Page) -> None:
    await visit(page, "/control-panel")
    await beat(page, 1800)

    print("  shift handover composer (typed, then cleared — nothing submitted)")
    try:
        composer = page.locator("textarea").first
        await composer.click()
        await composer.type("Handover: WT-101 is waiting on the DOT renewal at Atlas Transport.", delay=35)
        await beat(page, 2400)
        await composer.fill("")
        await beat(page, 1200)
    except Exception:
        print("  skip: handover composer not found")


async def settings(page: Page) -> None:
    await visit(page, "/settings")

    print("  tabs")
    for label in ("Cases & Workflows", "Finance & Resolution", "Fleet & Assets", "Shops & Vendors"):
        if await click_button(page, label):
            await beat(page, 2200)


async def recycle_bin(page: Page) -> None:
    await visit(page, "/bin")

    print("  category tabs")
    for label in ("Cases", "Trucks", "Trailers", "Companies", "Shops", "Media & Files"):
        if await click_button(page, label):
            await beat(page, 1700)

    print("  hover a Restore action (no click — nothing is restored)")
    try:
        restore = page.get_by_role("button", name=re.compile("Restore")).first
        await restore.wait_for(state="visible", timeout=5000)
        await restore.hover()
        await beat(page, 2400)
    except Exception:
        print("  skip: bin is empty, nothing to restore")


async def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False, slow_mo=350)
        context = await browser.new_context(
            viewport={"width": 1920, "height": 1080},
            record_video_dir=str(OUTPUT_DIR / "raw"),
            record_video_size={"width": 1920, "height": 1080},
        )
        page = await context.new_page()

        await page.goto(BASE_URL, wait_until="domcontentloaded")
        print("Sign in now if the app asks — waiting up to 3 minutes…")
        await wait_for_session(page)

        for step in (fleet, shops, gallery, reports, control_panel, settings, recycle_bin):
            try:
                await step(page)
            except Exception as exc:  # keep recording even if a page misbehaves
                print(f"  {step.__name__} failed: {exc}")

        video = page.video
        await context.close()  # required: the webm is only written on close
        await browser.close()

        if video is not None:
            path = await video.path()
            print(f"\nPhase 3 footage: {path}")
            print("Rename it to phase3.webm, then run the ffmpeg concat listed in the README/instructions.")


if __name__ == "__main__":
    asyncio.run(main())
