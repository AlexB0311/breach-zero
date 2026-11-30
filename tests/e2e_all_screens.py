import http.server
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST_DIR = Path(__file__).resolve().parent.parent / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def log_message(self, format, *args):
        pass


def start_server():
    server = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print(f"  [PASS] {msg}", flush=True)


def real_click(page, selector):
    """Verify element is visible AND unoccluded via elementFromPoint, then click cleanly."""
    res = page.evaluate(
        """(sel) => {
        const el = document.querySelector(sel);
        if (!el) return { ok: false, reason: 'not found' };
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return { ok: false, reason: 'zero size' };
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        if (!hit || (!el.contains(hit) && hit !== el)) {
            return { ok: false, reason: `occluded by ${hit ? hit.id || hit.className || hit.tagName : 'none'}` };
        }
        el.click();
        return { ok: true };
    }""",
        selector,
    )
    if not res["ok"]:
        raise AssertionError(f"Click blocked on {selector}: {res['reason']}")


def run_suite():
    server, port = start_server()
    base_url = f"http://127.0.0.1:{port}/"
    passed = 0

    def check(cond, msg):
        nonlocal passed
        assert_true(cond, msg)
        passed += 1

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )

            # ======================== 1. DESKTOP 1280x720 ========================
            print("\n=== DESKTOP 1280x720 E2E ===", flush=True)
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            page = ctx.new_page()
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on(
                "console",
                lambda m: errors.append(f"console.error: {m.text}")
                if m.type == "error" and "peerjs" not in m.text.lower()
                else None,
            )

            page.goto(base_url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function(
                "() => window.__BREACH_ZERO__ && !document.getElementById('main-menu').classList.contains('hidden')",
                timeout=30000,
            )
            page.wait_for_timeout(300)

            check(len(errors) == 0, f"Desktop boot 0 JS errors (got {errors})")

            # Topbar tabs: Jouer, Armurerie, Multijoueur, Carrière (Opérateurs hidden)
            visible_tabs = page.eval_on_selector_all(
                "#hub-nav .hub-tab",
                "els => els.filter(e => !e.classList.contains('hidden')).map(e => e.textContent.trim())",
            )
            check(
                visible_tabs == ["Jouer", "Armurerie", "Multijoueur", "Carrière"],
                f"Topbar has 4 clean tabs without Opérateurs: {visible_tabs}",
            )

            # 4 maps only (no Citadel, no Villa)
            map_ids = page.eval_on_selector_all(
                "#menu-maps .map-tile", "els => els.map(e => e.getAttribute('data-map'))"
            )
            check(
                map_ids == ["horizon_outpost", "alpine_chalet", "metro_labs", "port_kraken"],
                f"4 streamlined maps rendered: {map_ids}",
            )

            # 3 modes only
            mode_ids = page.eval_on_selector_all(
                "#menu-modes .pill-opt", "els => els.map(e => e.getAttribute('data-mode'))"
            )
            check(
                mode_ids == ["tdm", "domination", "gungame"],
                f"3 core modes rendered: {mode_ids}",
            )

            # 3D Map preview unobstructed on home screen
            layout = page.evaluate(
                """() => {
                const dock = document.querySelector('.play-dock').getBoundingClientRect();
                const hero = document.querySelector('.play-hero-meta').getBoundingClientRect();
                return { dockTop: dock.top, dockBottom: dock.bottom, heroBottom: hero.bottom, vh: window.innerHeight, vw: window.innerWidth, dockRight: dock.right };
            }"""
            )
            check(
                layout["dockTop"] > layout["vh"] * 0.50 and layout["heroBottom"] < layout["dockTop"],
                f"3D map preview unobstructed above dock (heroBottom={layout['heroBottom']:.0f}, dockTop={layout['dockTop']:.0f}/{layout['vh']})",
            )
            check(
                layout["dockBottom"] <= layout["vh"] + 2 and layout["dockRight"] <= layout["vw"] + 2,
                "Play dock fits cleanly inside viewport without clipping",
            )

            # Armory tab
            real_click(page, "#hub-nav .hub-tab[data-tab='armory']")
            page.wait_for_timeout(150)
            check(
                page.is_visible("#tab-armory.active") and page.is_visible("#armory-weapon-select"),
                "Armory tab opens with weapon gunsmith visible",
            )
            ld_tabs = page.locator("#armory-loadout-tabs .ld-tab-btn").count()
            check(ld_tabs == 5, f"5 customizable classes available in Armory ({ld_tabs})")
            has_rpg = page.evaluate(
                """() => {
                const sel = document.getElementById('armory-weapon-select');
                const opt = Array.from(sel.options).find(o => o.value === 'rpg7');
                if (!opt) return false;
                sel.value = 'rpg7';
                sel.dispatchEvent(new Event('change', { bubbles: true }));
                return opt.textContent.includes('RPG-7V') && opt.textContent.includes('Lance-roquette');
            }"""
            )
            page.wait_for_timeout(150)
            check(has_rpg and len(errors) == 0, f"RPG-7V Lance-roquette selectable & previewed in 3D Armory (ok={has_rpg})")
            real_click(page, "#armory-slot-switch .seg[data-slot='operator']")
            page.wait_for_timeout(120)
            op_hidden = page.eval_on_selector(
                "#armory-op-select", "el => el.closest('.field-row').classList.contains('hidden')"
            )
            check(
                op_hidden and page.is_visible("#armory-throwable"),
                "Equipment sub-tab hides operator picker (1 soldier) and shows grenade selector",
            )

            # Multiplayer tab
            real_click(page, "#hub-nav .hub-tab[data-tab='online']")
            page.wait_for_timeout(150)
            check(
                page.is_visible("#tab-online.active")
                and page.is_visible("#btn-net-host")
                and page.is_visible("#btn-net-join"),
                "Multiplayer tab visible with Host and Join controls",
            )
            page.evaluate("() => { document.getElementById('net-join-code').value = '12'; }")
            real_click(page, "#btn-net-join")
            page.wait_for_timeout(120)
            st_txt = page.text_content("#net-status") or ""
            check("INVALIDE" in st_txt.upper(), f"Invalid room code gives clear French feedback: {st_txt}")

            # Career tab
            real_click(page, "#hub-nav .hub-tab[data-tab='career']")
            page.wait_for_timeout(150)
            check(
                page.is_visible("#tab-career.active")
                and page.is_visible(".xp-bar-clean")
                and page.is_visible("#career-kpi-primary"),
                "Career tab visible with XP bar and KPIs",
            )

            # Settings & Controls modals from Home
            real_click(page, "#btn-open-settings")
            page.wait_for_timeout(120)
            check(page.is_visible("#settings-modal"), "Settings modal opens from Home topbar")
            real_click(page, "#btn-settings-close")
            page.wait_for_timeout(100)
            check(not page.is_visible("#settings-modal"), "Settings modal closes cleanly")

            real_click(page, "#btn-open-controls")
            page.wait_for_timeout(120)
            check(page.is_visible("#controls-modal"), "Controls modal opens from Home topbar")
            real_click(page, "#btn-controls-close")
            page.wait_for_timeout(100)
            check(not page.is_visible("#controls-modal"), "Controls modal closes cleanly")

            # Launch TDM match on Horizon Outpost
            real_click(page, "#hub-nav .hub-tab[data-tab='play']")
            page.wait_for_timeout(120)
            page.evaluate("() => window.__BREACH_ZERO__.startMatch('tdm', 'horizon_outpost', 'alpha')")
            page.wait_for_timeout(350)
            st = page.evaluate("() => window.__BREACH_ZERO__.getState()")
            check(
                st["state"] == "playing" and st["botsCount"] >= 6,
                f"TDM match active with bots spawned (state={st['state']}, bots={st['botsCount']})",
            )

            # CRITICAL: Open Settings FROM Pause Menu during active match!
            page.evaluate("() => window.__BREACH_ZERO__.app.togglePause()")
            page.wait_for_timeout(150)
            check(page.is_visible("#pause-menu"), "Pause menu opens during active match")
            real_click(page, "#btn-pause-settings")
            page.wait_for_timeout(150)
            check(page.is_visible("#settings-modal"), "Settings modal visible from Pause menu")
            real_click(page, "#btn-settings-close")
            page.wait_for_timeout(120)
            check(
                not page.is_visible("#settings-modal") and page.is_visible("#pause-menu"),
                "Settings modal was unoccluded on top of Pause menu and closed cleanly back to Pause",
            )
            real_click(page, "#btn-resume")
            page.wait_for_timeout(120)
            check(
                page.evaluate("() => window.__BREACH_ZERO__.getState().state") == "playing",
                "Resume returns cleanly to gameplay",
            )

            # CRITICAL: Kill a bot and verify smooth collapse animation (NOT frozen standing up!)
            bot_rot_x = page.evaluate(
                """() => {
                const app = window.__BREACH_ZERO__.app;
                const bot = app.bots.find(b => b.alive);
                if (!bot) return 0;
                bot.kill(true);
                // Step real TacticalAI.update(dt) 8 times (0.4s game time) to verify TacticalAI calls bot.updateVisuals for dead bots!
                const p = app.physics.getPlayerFeetPosition();
                const e = app.physics.getPlayerEyePosition(0);
                for (let i = 0; i < 8; i++) {
                    app.ai.update(0.05, app.bots, app.config.mode, 'action', null, 1, [], null, [], [], [], p, e, true, 'alpha');
                }
                return bot.bodyPivot.rotation.x;
            }"""
            )
            check(
                bot_rot_x < -0.8,
                f"Killed bot collapses smoothly via TacticalAI.update instead of freezing (bodyPivot.rotation.x={bot_rot_x:.2f})",
            )

            # CRITICAL: Explosion VFX triggers cleanly with 0 errors
            page.evaluate(
                """() => {
                const app = window.__BREACH_ZERO__.app;
                app.vfx.spawnExplosion(app.bots[0].position.clone(), 5.5);
            }"""
            )
            page.wait_for_timeout(150)
            # CRITICAL: RPG-7V Rocket Launcher equips, fires a live rocket and detonates cleanly
            rpg_res = page.evaluate(
                """() => {
                const app = window.__BREACH_ZERO__.app;
                const pos = app.renderer.camera.position.clone();
                const dir = pos.clone().set(0, -0.8, -0.6).normalize();
                app.throwables.fireRocket(pos, dir, 38, 5.6, 185, 320, 'alpha', 'TEST', 'RPG-7V LANCE-ROQUETTE', true);
                const launched = app.throwables.rockets.length;
                for (let i = 0; i < 100; i++) {
                    app.throwables.update(0.05, app.bots, pos, true, 'alpha', false);
                }
                return { launched, remaining: app.throwables.rockets.length, y: pos.y };
            }"""
            )
            check(
                rpg_res["launched"] >= 1 and rpg_res["remaining"] == 0 and len(errors) == 0,
                f"RPG-7V rocket fires, flies and detonates cleanly with 0 JS errors ({rpg_res}, errors={errors})",
            )

            # Launch Domination & Gun Game to confirm bots spawn in all 3 modes
            page.evaluate("() => window.__BREACH_ZERO__.startMatch('domination', 'alpine_chalet', 'alpha')")
            page.wait_for_timeout(300)
            st_dom = page.evaluate("() => window.__BREACH_ZERO__.getState()")
            check(
                st_dom["mode"] == "domination" and st_dom["botsCount"] >= 6,
                f"Domination on Alpine Chalet spawns bots cleanly (bots={st_dom['botsCount']})",
            )

            page.evaluate("() => window.__BREACH_ZERO__.startMatch('gungame', 'port_kraken', 'alpha')")
            page.wait_for_timeout(300)
            st_gg = page.evaluate("() => window.__BREACH_ZERO__.getState()")
            check(
                st_gg["mode"] == "gungame" and st_gg["botsCount"] >= 6,
                f"Gun Game on Port Kraken spawns bots cleanly (bots={st_gg['botsCount']})",
            )

            # Direct ?room= invite link test (fresh page: the running match saturates SwiftShader)
            page.close()
            page = ctx.new_page()
            page.set_default_timeout(15000)
            page.goto(f"{base_url}?room=BZ-7788", wait_until="commit", timeout=60000)
            page.wait_for_function(
                "() => window.__BREACH_ZERO__ && !document.getElementById('main-menu').classList.contains('hidden')",
                timeout=60000,
            )
            page.wait_for_timeout(350)
            prefilled = page.input_value("#net-join-code")
            check(
                prefilled == "BZ-7788" and page.is_visible("#tab-online.active"),
                f"Direct ?room=BZ-7788 link auto-opens Multiplayer tab and prefills code ({prefilled})",
            )
            page.close()
            ctx.close()

            # ======================== 2. MOBILE LANDSCAPE 844x390 ========================
            print("\n=== MOBILE LANDSCAPE 844x390 E2E ===", flush=True)
            mctx = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
            mpage = mctx.new_page()
            mpage.set_default_timeout(15000)
            merrors = []
            mpage.on("pageerror", lambda e: merrors.append(f"pageerror: {e}"))
            mpage.on(
                "console",
                lambda m: merrors.append(f"console.error: {m.text}")
                if m.type == "error" and "peerjs" not in m.text.lower()
                else None,
            )

            mpage.goto(base_url, wait_until="domcontentloaded", timeout=30000)
            mpage.wait_for_function(
                "() => window.__BREACH_ZERO__ && !document.getElementById('main-menu').classList.contains('hidden')",
                timeout=30000,
            )
            mpage.wait_for_timeout(300)
            check(len(merrors) == 0, f"Mobile 844x390 boot 0 JS errors (got {merrors})")

            mlayout = mpage.evaluate(
                """() => {
                const dock = document.querySelector('.play-dock').getBoundingClientRect();
                return { dockTop: dock.top, dockBottom: dock.bottom, dockRight: dock.right, vw: window.innerWidth, vh: window.innerHeight };
            }"""
            )
            check(
                mlayout["dockTop"] > 140
                and mlayout["dockRight"] <= mlayout["vw"] + 2
                and mlayout["dockBottom"] <= mlayout["vh"] + 2,
                f"Mobile home dock leaves upper 3D map preview open and fits viewport (dockTop={mlayout['dockTop']:.0f}/{mlayout['vh']})",
            )

            # Launch mobile match with touch controls active
            mpage.evaluate(
                "() => { window.__BREACH_ZERO__.setTouchMode('on'); window.__BREACH_ZERO__.startMatch('tdm', 'metro_labs', 'alpha'); }"
            )
            mpage.wait_for_timeout(350)
            touch_metrics = mpage.evaluate(
                """() => {
                const ids = ['tb-fire-r', 'tb-ads', 'tb-jump', 'tb-crouch', 'tb-reload', 'tb-melee', 'tb-swap', 'tb-gadget', 'tb-grenade'];
                const rects = ids.map(id => {
                    const el = document.getElementById(id);
                    const r = el.getBoundingClientRect();
                    const cs = getComputedStyle(el);
                    return { id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height, opacity: parseFloat(cs.opacity) };
                });
                let overlaps = [];
                for (let i = 0; i < rects.length; i++) {
                    for (let j = i + 1; j < rects.length; j++) {
                        const a = rects[i], b = rects[j];
                        if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
                            overlaps.push(`${a.id}<->${b.id}`);
                        }
                    }
                }
                const fire = rects.find(r => r.id === 'tb-fire-r');
                return { fireW: fire.w, fireOpacity: fire.opacity, overlaps, count: rects.length };
            }"""
            )
            check(
                touch_metrics["fireW"] <= 64 and touch_metrics["fireOpacity"] <= 0.88,
                f"Mobile fire button compact & slightly translucent (width={touch_metrics['fireW']:.0f}px, opacity={touch_metrics['fireOpacity']})",
            )
            check(
                len(touch_metrics["overlaps"]) == 0,
                f"Zero overlap across all {touch_metrics['count']} right-cluster touch buttons (overlaps={touch_metrics['overlaps']})",
            )

            # Mobile Pause -> Settings -> Close -> Resume
            mpage.evaluate("() => window.__BREACH_ZERO__.app.togglePause()")
            mpage.wait_for_timeout(150)
            real_click(mpage, "#btn-pause-settings")
            mpage.wait_for_timeout(150)
            check(mpage.is_visible("#settings-modal"), "Mobile Pause -> Settings modal opens on top")
            real_click(mpage, "#btn-settings-close")
            mpage.wait_for_timeout(120)
            real_click(mpage, "#btn-resume")
            mpage.wait_for_timeout(120)
            check(len(merrors) == 0, f"Mobile full gameplay + pause/settings flow 0 JS errors (got {merrors})")
            mctx.close()
            browser.close()

        print(f"\nALL {passed} E2E BROWSER CHECKS PASSED!", flush=True)
    finally:
        server.shutdown()


if __name__ == "__main__":
    run_suite()
