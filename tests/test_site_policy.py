from pathlib import Path
import unittest

from tools.site_policy import check_public


PUBLIC = Path(__file__).resolve().parents[1] / "public"


class SitePolicyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        lines = (PUBLIC / "_headers").read_text(encoding="utf-8").splitlines()
        headers = {}
        for line in lines[lines.index("/*") + 1:]:
            if not line.startswith(" "):
                break
            key, value = line.strip().split(": ", 1)
            headers[key.lower()] = value
        cls.headers = headers

    def test_policy_applies_to_every_path(self):
        self.assertEqual(self.headers["x-frame-options"], "DENY")
        self.assertEqual(self.headers["x-content-type-options"], "nosniff")
        self.assertEqual(self.headers["cross-origin-opener-policy"], "same-origin")
        self.assertEqual(self.headers["referrer-policy"], "same-origin")
        self.assertRegex(self.headers["strict-transport-security"], r"^max-age=[1-9][0-9]*$")
        for name in ("geolocation", "camera", "microphone", "payment", "usb"):
            self.assertIn(name + "=()", self.headers["permissions-policy"])

    def test_resource_allowlist(self):
        csp = self.headers["content-security-policy"]
        self.assertLess(len(csp) + len("  Content-Security-Policy: "), 2000)
        parts = [entry.strip().split() for entry in csp.split(";") if entry.strip()]
        rules = {name: values for name, *values in parts}
        self.assertEqual(len(parts), len(rules))
        for name in ("default-src", "base-uri", "frame-ancestors", "object-src", "form-action",
                     "script-src-attr", "style-src-attr", "worker-src", "connect-src", "frame-src", "trusted-types"):
            self.assertEqual(rules[name], ["'none'"], name)
        self.assertEqual(rules["script-src"], ["'self'"])
        self.assertNotIn("script-src-elem", rules)
        self.assertNotIn("style-src-elem", rules)
        self.assertEqual(rules["style-src"], ["'self'", "https://fonts.googleapis.com"])
        self.assertEqual(rules["font-src"], ["https://fonts.gstatic.com"])
        self.assertEqual(rules["img-src"], ["'self'", "data:"])
        self.assertEqual(rules["media-src"], ["'self'"])
        self.assertEqual(rules["require-trusted-types-for"], ["'script'"])
        self.assertIn("upgrade-insecure-requests", rules)

    def test_generated_pages_and_script_integrity(self):
        self.assertTrue((PUBLIC / "index.html").is_file())
        problems = []
        check_public(PUBLIC, problems.append)
        self.assertEqual([], problems)
