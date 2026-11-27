import os
import tempfile
import unittest

from app import ledger, speech
from app.engine import settle
from app.parser import norm, parse_auction, parse_weight, words_to_digits

AUCTION = "Lot 14, Ramesh Baramati, tamatar, rate 42 rupees, buyer Suresh Traders, 5000 advance"


class EngineTests(unittest.TestCase):
    def test_example_settlement(self):
        s = settle(42, 340, 18, 5000)
        self.assertEqual((s["gross"], s["commission"], s["hamali"], s["farmer_net"]), (14280.0, 856.8, 90.0, 8333.2))


class ParserTests(unittest.TestCase):
    def test_auction_fields(self):
        p = parse_auction(AUCTION, ledger.FARMERS, list(ledger.BUYERS))
        self.assertEqual((p["lot"], p["rate"], p["crop"], p["buyer"], p["advance"]), ("14", 42.0, "Tomato", "Suresh Traders", 5000.0))
        self.assertEqual(p["missing"], [])

    def test_devanagari_digits_and_weight(self):
        p = parse_weight("लॉट १४, १८ क्रेट, ३४० किलो")
        self.assertEqual((p["lot"], p["crates"], p["weight"]), ("14", 18, 340.0))

    def test_missing_rate_is_reported(self):
        p = parse_auction("lot 3 ramesh baramati tamatar buyer suresh traders", ledger.FARMERS, list(ledger.BUYERS))
        self.assertIn("rate", p["missing"])

    def test_words_to_digits_multilingual_phrases(self):
        cases = [
            ("forty two", "42"),
            ("बेचाळीस", "42"),
            ("बयालीस", "42"),
            ("पाच हजार", "5000"),
            ("zero", "0"),
            ("ninety nine", "99"),
            ("three hundred forty two", "342"),
            ("two lakh", "200000"),
            ("एक लाख", "100000"),
            ("पाच हजार अडवांस", "5000 अडवांस"),
            ("unknownword stays intact", "unknownword stays intact"),
            ("lot fourteen rate forty two", "lot 14 rate 42"),
        ]
        for phrase, expected in cases:
            with self.subTest(phrase=phrase):
                self.assertEqual(words_to_digits(phrase), expected)

    def test_norm_converts_spoken_numbers(self):
        p = parse_auction("lot fourteen ramesh baramati tamatar rate forty two buyer suresh traders", ledger.FARMERS, list(ledger.BUYERS))
        self.assertEqual((p["lot"], p["rate"]), ("14", 42.0))
        self.assertIn("42", norm("भाव बेचाळीस"))


class LedgerTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        os.environ["MANDI_DB_PATH"] = os.path.join(self._tmp.name, "mandi.db")
        ledger.reset()

    def tearDown(self):
        os.environ.pop("MANDI_DB_PATH", None)
        self._tmp.cleanup()

    def test_happy_path_settles(self):
        ledger.add_auction(AUCTION)
        r = ledger.add_weight("Lot 14, 18 crate, 340 kilo")
        self.assertEqual(r["status"], "settled")
        self.assertEqual(r["lot"]["settlement"]["farmer_net"], 8333.2)

    def test_unmatched_weight_is_queued_not_guessed(self):
        self.assertEqual(ledger.add_weight("Lot 99, 5 crate, 100 kilo")["status"], "unmatched")
        self.assertEqual(len(ledger.S["unmatched"]), 1)

    def test_duplicate_farmer_needs_review(self):
        r = ledger.add_auction("Lot 5, Ramesh, tamatar, rate 40, buyer Suresh Traders")
        self.assertEqual(r["lot"]["issues"], ["farmer_ambiguous"])
        ledger.confirm("5", farmer="Ramesh Indapur")
        self.assertEqual(ledger.S["lots"]["5"]["status"], "awaiting_weight")

    def test_credit_limit_blocks_until_approved(self):
        ledger.add_auction("Lot 7, Sunita Pawar, kanda, rate 30, buyer Patil Fruits")
        self.assertEqual(ledger.add_weight("Lot 7, 10 crate, 200 kilo")["status"], "needs_review")
        self.assertEqual(ledger.confirm("7", approve=True)["status"], "settled")

    def test_low_confidence_asks_to_repeat(self):
        self.assertEqual(ledger.add_auction(AUCTION, conf=0.5)["status"], "repeat")

    def test_command_rate_change_recalculates_settled_lot(self):
        ledger.add_auction(AUCTION)
        ledger.add_weight("Lot 14, 18 crate, 340 kilo")
        res = ledger.command("lot 14 rate 45")
        self.assertEqual(res["old_payout"], 8333.2)
        self.assertEqual(res["new_payout"], 9292.0)
        self.assertEqual(ledger.BUYERS["Suresh Traders"]["outstanding"], 15300.0)
        self.assertTrue(any(a["action"] == "rate_change" for a in ledger.S["audit"]))

    def test_command_cancel_reverses_buyer_outstanding(self):
        ledger.add_auction(AUCTION)
        ledger.add_weight("Lot 14, 18 crate, 340 kilo")
        self.assertEqual(ledger.BUYERS["Suresh Traders"]["outstanding"], 14280.0)
        res = ledger.command("cancel lot 14")
        self.assertEqual(res["status"], "cancelled")
        self.assertEqual(ledger.BUYERS["Suresh Traders"]["outstanding"], 0.0)

    def test_command_undo_reverts_last_change(self):
        ledger.add_auction(AUCTION)
        ledger.add_weight("Lot 14, 18 crate, 340 kilo")
        ledger.command("lot 14 rate 45")
        self.assertEqual(ledger.S["lots"]["14"]["rate"], 45.0)
        res = ledger.command("undo")
        self.assertEqual(res["status"], "ok")
        self.assertEqual(ledger.S["lots"]["14"]["rate"], 42.0)
        self.assertEqual(ledger.S["lots"]["14"]["settlement"]["farmer_net"], 8333.2)
        self.assertEqual(ledger.S["audit"][0]["action"], "undo")

    def test_sqlite_persists_across_reload_and_exports_csv(self):
        ledger.add_auction(AUCTION)
        ledger.add_weight("Lot 14, 18 crate, 340 kilo")
        ledger.S["lots"].clear()
        ledger.init_db()
        self.assertIn("14", ledger.S["lots"])
        self.assertEqual(ledger.S["lots"]["14"]["settlement"]["farmer_net"], 8333.2)
        csv_text = ledger.export_csv()
        lines = [line for line in csv_text.strip().splitlines() if line]
        self.assertEqual(len(lines), 2)
        self.assertTrue(lines[0].startswith("lot,farmer,crop,weight,rate,gross,commission,hamali,advance,farmer_net,buyer"))
        self.assertIn("14,Ramesh Baramati,Tomato,340.0,42.0,14280.0,856.8,90.0,5000.0,8333.2,Suresh Traders", lines[1])


class SpeechTests(unittest.TestCase):
    def test_missing_stt_key_uses_browser_fallback(self):
        old = os.environ.pop("STT_API_KEY", None)
        try:
            info = speech.status_info()
            self.assertFalse(info["configured"])
            self.assertEqual(info["message"], "key not set, using browser speech recognition")
        finally:
            if old is not None:
                os.environ["STT_API_KEY"] = old


if __name__ == "__main__":
    unittest.main()
