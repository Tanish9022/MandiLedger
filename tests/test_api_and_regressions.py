import json
import os
import tempfile
import unittest

from app import ledger, main, parser
from app.engine import settle


class EngineValidationTests(unittest.TestCase):
    def test_rejects_non_positive_rate_and_weight(self):
        with self.assertRaises(ValueError):
            settle(0, 100, 5, 0)
        with self.assertRaises(ValueError):
            settle(-10, 100, 5, 0)
        with self.assertRaises(ValueError):
            settle(40, 0, 5, 0)
        with self.assertRaises(ValueError):
            settle(40, 100, -1, 0)
        with self.assertRaises(ValueError):
            settle(40, 100, 5, -50)

    def test_half_up_rounding(self):
        s = settle(33.33, 15.5, 3, 0)
        self.assertEqual(s["gross"], 516.62)
        self.assertEqual(s["commission"], 31.0)
        self.assertEqual(s["hamali"], 15.0)
        self.assertEqual(s["farmer_net"], 470.62)


class RegressionTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        os.environ["MANDI_DB_PATH"] = os.path.join(self._tmp.name, "mandi.db")
        ledger.reset()

    def tearDown(self):
        os.environ.pop("MANDI_DB_PATH", None)
        self._tmp.cleanup()

    def test_bug01_settled_lot_rate_increase_enforces_credit_limit(self):
        # Patil Fruits: limit 15000, outstanding 12000 -> 2000 fits, 10000 exceeds
        ledger.add_auction("Lot 20, Sunita Pawar, kanda, rate 10, buyer Patil Fruits")
        w = ledger.add_weight("Lot 20, 10 crate, 200 kilo")
        self.assertEqual(w["status"], "settled")
        self.assertEqual(ledger.BUYERS["Patil Fruits"]["outstanding"], 14000.0)

        res = ledger.command("lot 20 rate 50")
        self.assertEqual(res["status"], "needs_review")
        self.assertIn("credit_limit", res["lot"]["issues"])
        self.assertIsNone(res["lot"]["settlement"])
        # Prior 2000 bill was reversed while awaiting credit approval
        self.assertEqual(ledger.BUYERS["Patil Fruits"]["outstanding"], 12000.0)

        approved = ledger.confirm("20", approve=True)
        self.assertEqual(approved["status"], "settled")
        self.assertEqual(ledger.BUYERS["Patil Fruits"]["outstanding"], 22000.0)

    def test_bug02_assign_unmatched_and_undo_restores_unmatched_atomically(self):
        ledger.add_weight("Lot 99, 5 crate, 100 kilo")
        self.assertEqual(len(ledger.S["unmatched"]), 1)

        # Assigning to a non-existent lot must NOT delete the unmatched entry
        bad = ledger.assign_unmatched(0, "999")
        self.assertEqual(bad["status"], "repeat")
        self.assertEqual(len(ledger.S["unmatched"]), 1)

        # Assign to open Lot 14, then undo -> unmatched entry must be restored
        ledger.add_auction("Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders")
        assigned = ledger.assign_unmatched(0, "14")
        self.assertEqual(assigned["status"], "settled")
        self.assertEqual(len(ledger.S["unmatched"]), 0)

        undid = ledger.command("undo")
        self.assertEqual(undid["status"], "ok")
        self.assertIsNone(ledger.S["lots"]["14"]["weight"])
        self.assertEqual(ledger.S["lots"]["14"]["status"], "awaiting_weight")
        self.assertEqual(len(ledger.S["unmatched"]), 1)

    def test_bug03_negative_payout_held_for_review_and_invalid_bounds_rejected(self):
        self.assertEqual(
            ledger.add_auction("Lot 1, Ramesh Baramati, tamatar, rate 0, buyer Suresh Traders")["status"],
            "repeat",
        )
        self.assertEqual(
            ledger.add_weight("Lot 1, 0 crate, 100 kilo")["status"],
            "repeat",
        )

        # Advance 5000 exceeds gross 1000 - comm 60 - hamali 25
        ledger.add_auction("Lot 8, Ramesh Baramati, tamatar, rate 10, buyer Suresh Traders, 5000 advance")
        res = ledger.add_weight("Lot 8, 5 crate, 100 kilo")
        self.assertEqual(res["status"], "needs_review")
        self.assertIn("negative_payout", res["lot"]["issues"])
        self.assertIsNone(res["lot"]["settlement"])

        # Explicit agent approval settles if intended
        approved = ledger.confirm("8", approve=True)
        self.assertEqual(approved["status"], "settled")
        self.assertEqual(approved["settlement"]["farmer_net"], -4085.0)


class ApiEndpointTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        os.environ["MANDI_DB_PATH"] = os.path.join(self._tmp.name, "mandi.db")
        ledger.reset()

    def tearDown(self):
        os.environ.pop("MANDI_DB_PATH", None)
        self._tmp.cleanup()

    def test_routes_registered_and_health_ok(self):
        paths = {getattr(r, "path", "") for r in main.app.routes}
        for expected in ("/health", "/api/state", "/api/speech/status", "/api/export.csv",
                         "/api/auction", "/api/weight", "/api/command", "/api/confirm",
                         "/api/assign", "/api/reset"):
            self.assertIn(expected, paths)

        self.assertEqual(main.health(), {"status": "ok", "database": "ok"})

    def test_health_returns_503_when_db_unusable(self):
        # Point MANDI_DB_PATH to a directory path so sqlite3.connect fails
        os.environ["MANDI_DB_PATH"] = self._tmp.name
        resp = main.health()
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(json.loads(resp.body), {"status": "error", "database": "unavailable"})

    def test_end_to_end_api_handlers_and_reset(self):
        st = main.speech_status()
        self.assertIn("configured", st)

        a = main.auction(main.Speech(
            text="Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders, 5000 advance",
            confidence=0.95,
        ))
        self.assertEqual(a["status"], "awaiting_weight")

        dup = main.auction(main.Speech(
            text="Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders",
            confidence=1.0,
        ))
        self.assertEqual(dup["status"], "repeat")

        w = main.weight(main.Speech(text="Lot 14, 18 crate, 340 kilo", confidence=0.95))
        self.assertEqual(w["status"], "settled")

        state = main.state()
        self.assertEqual(len(state["lots"]), 1)
        self.assertIsNotNone(state["lots"][0]["slips"])
        self.assertIn("Pay farmer: Rs 8333.20", state["lots"][0]["slips"]["patti"])

        csv_resp = main.export_csv()
        self.assertEqual(csv_resp.media_type, "text/csv")
        self.assertIn("14,Ramesh Baramati,Tomato,340.0,42.0,14280.0,856.8,90.0,5000.0,8333.2,Suresh Traders",
                      csv_resp.body.decode("utf-8"))

        cmd = main.command(main.Command(text="lot 14 rate 0", confidence=1.0))
        self.assertEqual(cmd["status"], "repeat")

        rst = main.reset()
        self.assertEqual(rst, {"ok": True})
        self.assertEqual(main.state()["lots"], [])

    def test_static_assets_present_for_mount(self):
        for rel in ("index.html", "styles.css", "manifest.webmanifest", "sw.js",
                    "js/app.js", "js/api.js", "js/router.js", "js/ui.js", "js/voice.js", "js/queue.js"):
            self.assertTrue(os.path.isfile(os.path.join("app", "static", rel)), f"Missing static asset {rel}")


class ParserVocabularyTests(unittest.TestCase):
    def test_lot_misrecognition_variants_with_numbers(self):
        for variant in ("plot 25", "lord 25", "log 25", "plot twenty five"):
            with self.subTest(variant=variant):
                p = parser.parse_auction(
                    f"{variant}, Ramesh Indapur, onion, rate forty two rupees, buyer Suresh Traders, five thousand advance",
                    ledger.FARMERS,
                    list(ledger.DEFAULT_BUYERS),
                )
                self.assertEqual(p["lot"], "25")
                self.assertEqual(p["rate"], 42.0)
                self.assertEqual(p["advance"], 5000.0)
                self.assertEqual(p["crop"], "Onion")
                self.assertEqual(p["buyer"], "Suresh Traders")
                self.assertEqual(p["farmer_candidates"][0]["name"], "Ramesh Indapur")
                self.assertEqual(p["missing"], [])

    def test_non_lot_words_without_word_boundary_or_number_not_matched(self):
        p = parser.parse_auction(
            "catalog 25, Ramesh Indapur, onion, rate 42, buyer Suresh Traders",
            ledger.FARMERS,
            list(ledger.DEFAULT_BUYERS),
        )
        self.assertIsNone(p["lot"])
        self.assertIn("lot", p["missing"])

    def test_kilogram_and_compound_numbers_in_weight(self):
        w = parser.parse_weight("plot 25, twenty crates, one hundred and fifty kilogram")
        self.assertEqual((w["lot"], w["crates"], w["weight"]), ("25", 20, 150.0))
        self.assertEqual(w["missing"], [])


if __name__ == "__main__":
    unittest.main()
