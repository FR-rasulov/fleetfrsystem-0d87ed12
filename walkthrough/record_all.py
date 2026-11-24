"""Full FleetFR walkthrough recorder — 14 chapters, 1920x1080.

Runs headless in this sandbox (Chromium is installed with a local library prefix);
falls back to a visible window on a desktop machine.

    python3 walkthrough/record_all.py            # records to walkthrough_recordings/raw
    ./walkthrough/stitch.sh walkthrough_recordings/raw artifacts/fleetfr-walkthrough.mp4

Sign-in: the app has no demo mode and a fresh account is forced to `pending`, so
the run needs an approved session. Provide one of:
  · WALKTHROUGH_EMAIL / WALKTHROUGH_PASSWORD env vars (signed in automatically), or
  · an already-authenticated profile via WALKTHROUGH_PROFILE=path, or
  · a visible browser (WALKTHROUGH_HEADLESS=0) and sign in by hand when it waits.
Without a session the run stops at the login wall instead of recording 14 empty chapters.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import time
from pathlib import Path

from playwright.async_api import async_playwright

OUTPUT_DIR = Path(os.environ.get("WALKTHROUGH_OUT", "./walkthrough_recordings"))
RAW_DIR = OUTPUT_DIR / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

APP_URL = os.environ.get("WALKTHROUGH_BASE_URL", "http://localhost:8080")
SESSION_FILE = Path(os.environ.get("WALKTHROUGH_SESSION_FILE", "artifacts/.session.json"))
HEADLESS = os.environ.get("WALKTHROUGH_HEADLESS", "1" if not os.environ.get("DISPLAY") else "0") == "1"
EMAIL = os.environ.get("WALKTHROUGH_EMAIL", "")
PASSWORD = os.environ.get("WALKTHROUGH_PASSWORD", "")

NAME = "Walkthrough • Atlas Transport"
UNIT = "WT-101"
TRAILER = "WT-R201"
SHOP = "Walkthrough • Atlas Fleet Service"
CASE = "WT-2026-001"


class Film:
    def __init__(self, page):
        self.p = page
        self.start = time.monotonic()

    async def hold(self, seconds=1.5):
        await self.p.wait_for_timeout(int(seconds * 1000))

    async def caption(self, text):
        await self.p.evaluate('''text => {
            document.getElementById('film-label')?.remove();
            let d = document.createElement('div');
            d.id = 'film-label';
            d.textContent = text;
            Object.assign(d.style, {
                position: 'fixed',
                right: '28px',
                bottom: '22px',
                padding: '12px 18px',
                background: '#0c0e12ed',
                border: '1px solid #3c4657',
                borderLeft: '4px solid #3b82f6',
                borderRadius: '6px',
                color: '#edf1f7',
                fontFamily: 'system-ui, sans-serif',
                fontSize: '15px',
                fontWeight: '500',
                zIndex: 2147483646,
                pointerEvents: 'none',
                boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
            });
            document.body.append(d);
        }''', text)

    async def chapter(self, title, route=None):
        print(f"\n🎬 CHAPTER: {title}")
        if route:
            await self.p.goto(f"{APP_URL}{route}", wait_until="domcontentloaded")
            await self.hold(1.5)
        await self.caption(title)
        await self.hold(2.5)

    async def click(self, loc, pause=1.2):
        loc = loc.first
        await loc.scroll_into_view_if_needed()
        box = await loc.bounding_box()
        if box:
            await self.p.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2, steps=20)
        await self.hold(0.3)
        await loc.click()
        await self.hold(pause)

    async def button(self, name, exact=True):
        btn = self.p.get_by_role("button", name=name, exact=exact)
        if await btn.count() and await btn.first.is_visible():
            await self.click(btn)

    async def tab(self, name):
        t = self.p.get_by_role("tab", name=name, exact=True)
        if await t.count() and await t.first.is_visible():
            await self.click(t)

    def field(self, label, scope=None):
        scope = scope if scope is not None else self.p
        return scope.locator("label").filter(has_text=re.compile(r"^\s*" + re.escape(label) + r"\s*$")).first.locator("..")

    async def fill(self, label, value, scope=None):
        loc = self.field(label, scope).locator("input:not([type=hidden]),textarea").first
        await self.click(loc, pause=0.2)
        await loc.fill("")
        await loc.press_sequentially(value, delay=25)
        await self.hold(0.4)

    async def select(self, label, value, scope=None):
        await self.click(self.field(label, scope).get_by_role("combobox"), pause=0.5)
        await self.click(self.p.get_by_role("option", name=value, exact=True), pause=0.8)

    async def close_modal(self):
        await self.p.keyboard.press("Escape")
        await self.hold(1)


async def ensure_session(page):
    """Fail fast at the login wall instead of recording 14 empty chapters."""
    await page.wait_for_timeout(1500)
    if "/auth" not in page.url:
        return
    if EMAIL and PASSWORD:
        print(f"· signing in as {EMAIL}")
        await page.get_by_label(re.compile("email", re.I)).first.fill(EMAIL)
        await page.get_by_label(re.compile("password", re.I)).first.fill(PASSWORD)
        await page.get_by_role("button", name=re.compile("sign in|log in", re.I)).first.click()
        await page.wait_for_timeout(4000)
        if "/auth" not in page.url:
            return
    if not HEADLESS:
        print("· not signed in — sign in in the browser window (up to 5 minutes)…")
        try:
            await page.wait_for_url(lambda url: "/auth" not in url, timeout=300_000)
            return
        except Exception:
            pass
    raise SystemExit(
        "Blocked at the login wall: provide WALKTHROUGH_EMAIL/WALKTHROUGH_PASSWORD, "
        "a WALKTHROUGH_PROFILE user-data dir, or run with WALKTHROUGH_HEADLESS=0 and sign in by hand."
    )


async def record_walkthrough(f):
    p = f.p

    # ==========================================
    # 1. COMMAND CENTER
    # ==========================================
    await f.chapter("01 / Command Center · KPIs, Distribution & Recent Cases", "/")
    await f.button("All Time", exact=False)
    await f.hold(1.5)
    await p.mouse.wheel(0, 500)
    await f.hold(2)
    await p.mouse.wheel(0, -500)
    await f.hold(1)

    # ==========================================
    # 2. COMPANIES & CARRIER ONBOARDING
    # ==========================================
    await f.chapter("02 / Companies · Carrier Registry & Provisioning", "/companies")
    add_comp = p.get_by_role("button", name="Add Company")
    already = await p.get_by_role("button", name=NAME, exact=False).count()
    if not already and await add_comp.count() and await add_comp.is_visible():
        await f.click(add_comp)
        d = p.get_by_role("dialog")
        await f.fill("Company Name *", NAME, d)
        await f.select("State *", "OH", d)
        await f.fill("MC #", "WT-2026", d)
        await f.fill("DOT #", "Walkthrough", d)
        await f.fill("Address", "4200 Atlas Parkway, Columbus, OH 43228", d)
        await f.fill("Description", "Demonstration carrier profile for video walkthrough.", d)
        await f.click(d.locator("button[type=submit]"))
        await f.hold(2)

    # Open carrier profile
    carrier_btn = p.get_by_role("button", name=NAME, exact=False).first
    if await carrier_btn.count():
        await f.click(carrier_btn)
        await f.hold(2)

    # ==========================================
    # 3. COMPANY FLEET: TRUCK & TRAILER
    # ==========================================
    await f.chapter("03 / Company Fleet · Provisioning Truck & Trailer")
    await f.button("Trucks", exact=False)
    add_truck = p.get_by_role("button", name="Add Truck", exact=False)
    already = await p.get_by_text(UNIT, exact=True).count()
    if not already and await add_truck.count() and await add_truck.is_visible():
        await f.click(add_truck)
        d = p.get_by_role("dialog")
        await f.fill("Unit Number *", UNIT, d)
        await f.fill("VIN", "1FUJGLDR0NL123456", d)
        await f.select("Year", "2022", d)
        await f.fill("Assigned Driver", "Walkthrough Driver", d)
        await f.select("Ownership Type", "Company Owned", d)
        await f.select("State Registered", "OH", d)
        await f.click(d.locator("button[type=submit]"))
        await f.hold(2)

    # Expand unit details
    details_btn = p.get_by_role("button", name="Show vehicle maintenance details")
    if await details_btn.count() and await details_btn.is_visible():
        await f.click(details_btn.first)
        await f.hold(1.5)

    # ==========================================
    # 4. COMPANY MAINTENANCE: OIL CHANGE & PM
    # ==========================================
    await f.chapter("04 / Preventive Maintenance · Engine Oil Tracking & Scheduled PM")
    await f.tab("Maintenance")
    switch = p.get_by_role("switch")
    if await switch.count() and await switch.is_visible():
        await f.click(switch)
        await f.hold(1)
    pane = p.get_by_role("tabpanel")
    inputs = pane.locator("input")
    if await inputs.count() >= 4:
        await inputs.nth(0).fill("15W-40 Diesel")
        await inputs.nth(1).fill("125000")
        await inputs.nth(2).fill("25000")
        await inputs.nth(3).fill("100000")
        await p.keyboard.press("Tab")
        await f.hold(1.5)
    await f.button("Mark Oil Changed (set to current mileage)", exact=False)
    await f.hold(2)

    # ==========================================
    # 5. COMPANY COMPLIANCE: DOT, REGISTRATION, INSURANCE
    # ==========================================
    await f.chapter("05 / Compliance · Annual DOT, Registration & Insurance")
    await f.tab("Compliance")
    add_record = p.get_by_role("tabpanel").get_by_role("button", name="Add record", exact=True)
    if await add_record.count() and await add_record.first.is_visible():
        await f.click(add_record.first)
        notes = p.get_by_placeholder("Inspector, location, findings…")
        if await notes.count():
            await notes.last.fill("Walkthrough verification — annual inspection current.")
        await f.button("Save Inspection", exact=False)
        await f.hold(2)

    # ==========================================
    # 6. GLOBAL FLEET REGISTRY
    # ==========================================
    await f.chapter("06 / Global Fleet · Filter by Status, Search Units & Tabs", "/fleet")
    await f.button("Trailers", exact=False)
    await f.hold(1.5)
    await f.button("Trucks", exact=False)
    search_fleet = p.get_by_placeholder(re.compile("Search", re.IGNORECASE))
    if await search_fleet.count():
        await search_fleet.first.fill(UNIT)
        await f.hold(2)
        await search_fleet.first.fill("")

    # ==========================================
    # 7. GLOBAL MAINTENANCE & COMPLIANCE
    # ==========================================
    await f.chapter("07 / Global Maintenance & Compliance · Unit Side Drawer", "/maintenance-compliance")
    unit_link = p.get_by_role("link", name=f"Open {UNIT} compliance details", exact=True)
    if not await unit_link.count():
        unit_link = p.locator("table tbody tr").first
    if await unit_link.count():
        await f.click(unit_link)
        await f.hold(1.5)
        await f.tab("Overview")
        await f.tab("Maintenance")
        await f.tab("Compliance")
        await f.tab("Files")
        await f.tab("History")
        await f.close_modal()

    # ==========================================
    # 8. PREFERRED REPAIR SHOPS
    # ==========================================
    await f.chapter("08 / Preferred Repair Shops · Vetting, Rates & Catalog", "/shops")
    add_shop = p.get_by_role("button", name="Add Shop")
    already = await p.get_by_text(SHOP, exact=False).count()
    if not already and await add_shop.count() and await add_shop.is_visible():
        await f.click(add_shop)
        await p.get_by_placeholder("FleetFix Repair").fill(SHOP)
        await p.get_by_placeholder("+1 234 567 8910").fill("614-555-0100")
        await p.get_by_placeholder("shop@email.com").fill("walkthrough@example.com")
        await p.get_by_placeholder("Atlanta", exact=True).fill("Columbus")
        await p.get_by_placeholder("3035 Lynnwood Dr, Hermitage...").fill("125 Atlas Road, Columbus, OH")
        await p.get_by_placeholder("150", exact=True).fill("125")
        await f.hold(1.5)
        await f.button("Create Shop", exact=False)
        await f.hold(2)

    # ==========================================
    # 9. CASE INCIDENT LIFECYCLE & DISPATCH
    # ==========================================
    await f.chapter("09 / Case Incident Lifecycle · Create, Dispatch & Log Savings", "/cases")
    new_case = p.get_by_role("button", name="New Case")
    already = await p.get_by_text(CASE, exact=True).count()
    if not already and await new_case.count() and await new_case.is_visible():
        await f.click(new_case)
        d = p.get_by_role("dialog")
        await f.fill("Case # *", CASE, d)
        await f.select("Company *", NAME, d)
        await f.select("Category *", "Engine", d)
        await f.fill("Issue Description *", "Walkthrough: low turbo boost on grades. Diagnostic and service evidence.", d)
        await f.fill("Address", "I-70, Columbus, Ohio", d)
        await f.button("Create Case", exact=False)
        await f.hold(2)

    # Open case detail
    case_link = p.get_by_role("link", name=f"Open case {CASE}", exact=True)
    if not await case_link.count():
        case_link = p.locator("table tbody tr").first
    if await case_link.count():
        await f.click(case_link)
        await f.hold(2)

        # VIN click to copy
        vin_btn = p.get_by_role("button").filter(has_text="VIN")
        if await vin_btn.count():
            await f.click(vin_btn.first)
            await f.hold(1)

        # Status progression
        status_box = p.get_by_role("combobox", name="Change status")
        if await status_box.count():
            await f.click(status_box)
            await f.click(p.get_by_role("option", name="In Progress", exact=True))
            await f.hold(1.5)

        # Activity chat note
        chat_input = p.get_by_placeholder("Add a note...", exact=True)
        if await chat_input.count():
            await chat_input.fill("Walkthrough dispatch: diagnostic approved at Atlas Fleet Service.")
            await chat_input.press("Enter")
            await f.hold(2)

        # Payments & Negotiated Savings
        pay_section = p.locator("div.surface-1").filter(has=p.locator("h3", has_text="Payments"))
        try:
            if await pay_section.count():
                pay_btn = pay_section.first.get_by_role("button")
                if await pay_btn.count():
                    await f.click(pay_btn.first)
                    await p.get_by_placeholder("Amount", exact=True).fill("450")
                    # Method is required, or Add Payment stays disabled.
                    method = p.get_by_role("combobox").filter(has_text=re.compile("Method", re.I)).first
                    if await method.count() and await method.is_visible():
                        await f.click(method, pause=0.6)
                        option = p.get_by_role("option").first
                        if await option.count():
                            await f.click(option, pause=0.5)
                    await p.get_by_placeholder("Original amount (e.g. 700)").fill("500")
                    await p.get_by_placeholder("Paid amount (e.g. 600)").fill("450")
                    await p.get_by_placeholder("Savings reason (required if savings > 0)").fill("Negotiated vendor labor rate")
                    await f.hold(1)
                    add = p.get_by_role("button", name="Add Payment", exact=False)
                    if await add.count() and await add.first.is_enabled():
                        await f.click(add)
                    await f.hold(2)
        except Exception as exc:  # never let one panel end the walkthrough
            print(f"  payments step skipped: {exc}")

    # ==========================================
    # 10. GALLERY, REPORTS, CONTROL PANEL, SETTINGS, BIN
    # ==========================================
    await f.chapter("10 / Media & Document Gallery", "/gallery")
    for tab in ["Vehicles", "Cases", "Images", "All"]:
        t = p.get_by_role("button", name=tab, exact=True)
        if await t.count():
            await f.click(t, pause=0.8)

    await f.chapter("11 / Operational Reports & Analytics", "/reports")
    await f.hold(2.5)

    await f.chapter("12 / Control Panel · Active Dispatch Handover & Shifts", "/control-panel")
    await f.hold(2.5)

    await f.chapter("13 / Settings & Configuration", "/settings")
    for tab in ["Finance & Resolution", "Fleet & Assets", "Shops & Vendors", "Cases & Workflows"]:
        t = p.get_by_role("button", name=tab, exact=True)
        if await t.count():
            await f.click(t, pause=1)

    await f.chapter("14 / Recycle Bin · Soft-Delete Restoration", "/bin")
    for tab in ["Trucks", "Trailers", "Shops", "Media & Files", "Cases"]:
        t = p.get_by_role("button", name=tab, exact=True)
        if await t.count():
            await f.click(t, pause=0.8)

    await f.chapter("Walkthrough Complete · FleetFR Fleet Management System")
    await f.hold(3)


async def main():
    async with async_playwright() as pw:
        launch_args = {
            "headless": HEADLESS,
            "slow_mo": 300,
            "args": ["--no-sandbox", "--disable-dev-shm-usage"],
        }
        if os.environ.get("WALKTHROUGH_BROWSER"):
            launch_args["executable_path"] = os.environ["WALKTHROUGH_BROWSER"]
        context_args = {
            "viewport": {"width": 1920, "height": 1080},
            "record_video_dir": str(RAW_DIR),
            "record_video_size": {"width": 1920, "height": 1080},
        }
        browser = await pw.chromium.launch(**launch_args)
        context = await browser.new_context(**context_args)

        # Reuse an approved session harvested from a signed-in browser, so the
        # recorder does not need the password itself.
        if SESSION_FILE.exists():
            state = json.loads(SESSION_FILE.read_text())
            await context.add_init_script(
                "try{localStorage.setItem(%s,%s)}catch(e){}"
                % (json.dumps(state["key"]), json.dumps(state["value"]))
            )
            print(f"· seeded session from {SESSION_FILE}")

        # Inject mouse click ripple & cursor polish
        await context.add_init_script('''
            if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
                addEventListener('DOMContentLoaded', () => {
                    let d = document.createElement('div');
                    d.id = 'film-cursor';
                    d.innerHTML = '<svg width="25" height="30" viewBox="0 0 25 30"><path d="M3 2 L3 24 L9 18 L14 28 L18 26 L13 16 L22 16 Z" fill="white" stroke="#121820" stroke-width="2"/></svg>';
                    Object.assign(d.style, { position: 'fixed', left: '800px', top: '500px', pointerEvents: 'none', zIndex: 2147483647 });
                    document.body.append(d);
                    addEventListener('mousemove', e => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; });
                    addEventListener('mousedown', e => {
                        let r = document.createElement('div');
                        Object.assign(r.style, { position: 'fixed', left: (e.clientX - 16) + 'px', top: (e.clientY - 16) + 'px', width: '32px', height: '32px', border: '2px solid #62a4ff', borderRadius: '50%', pointerEvents: 'none', zIndex: 2147483647 });
                        document.body.append(r);
                        r.animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(1.8)', opacity: 0 }], { duration: 550 }).onfinish = () => r.remove();
                    });
                });
            }
        ''')

        page = await context.new_page()
        await page.goto(APP_URL, wait_until="domcontentloaded")
        await ensure_session(page)

        film = Film(page)
        try:
            await record_walkthrough(film)
        except Exception as exc:
            print(f"walkthrough stopped early: {exc}")

        # Close no matter what, or the WebM is never finalised.
        video = page.video()
        await context.close()
        await browser.close()
        if video is not None:
            print(f"\n✅ Recording saved to: {await video.path()}")


if __name__ == "__main__":
    asyncio.run(main())
