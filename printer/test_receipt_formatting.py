import unittest

from receipt_formatting import format_date, format_phone


class ReceiptFormattingTests(unittest.TestCase):
    def test_formats_utc_timestamp_in_colombia_time(self):
        self.assertEqual(format_date("2026-11-28T05:07:00Z"), "28/11/2026 00:07")

    def test_keeps_naive_timestamp_as_colombia_local_time(self):
        self.assertEqual(format_date("2026-11-28T00:07:00"), "28/11/2026 00:07")

    def test_removes_colombia_country_code_from_twelve_digit_phone(self):
        self.assertEqual(format_phone("+57 317 532 5038"), "3175325038")

    def test_keeps_local_and_non_colombian_phone_formats(self):
        self.assertEqual(format_phone("3175325038"), "3175325038")
        self.assertEqual(format_phone("+1 415 555 2671"), "+1 415 555 2671")


if __name__ == "__main__":
    unittest.main()
