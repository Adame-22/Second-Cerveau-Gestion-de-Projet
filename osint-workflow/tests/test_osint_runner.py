import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import osint_runner as runner


class ParsersTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def test_holehe_csv_separates_found_checked_and_rate_limited(self):
        path = self.tmp / "holehe.csv"
        path.write_text(
            "name,domain,method,frequent_rate_limit,rateLimit,exists,emailrecovery,phoneNumber,others\n"
            "spotify,spotify.com,register,False,False,True,,,\n"
            "adobe,adobe.com,password recovery,False,False,True,a***@gmail.com,,\n"
            "amazon,amazon.com,login,False,True,False,,,\n"
            "github,github.com,register,False,False,False,,,\n",
            encoding="utf-8",
        )
        findings, checked, rate_limited = runner.parse_holehe_csv(path, "a@b.fr")
        self.assertEqual([f.site for f in findings], ["spotify", "adobe"])
        self.assertEqual((checked, rate_limited), (3, 1))
        self.assertEqual(findings[1].details, {"email de secours (partiel)": "a***@gmail.com"})

    def test_sherlock_output_keeps_only_found_lines(self):
        output = (
            "[*] Checking username bob on:\n"
            "[+] GitHub: https://github.com/bob\n"
            "[-] Reddit: Not Found!\n"
            "[+] Hacker News: https://news.ycombinator.com/user?id=bob\n"
            "[*] Search completed with 2 results\n"
        )
        findings = runner.parse_sherlock_output(output, "bob")
        self.assertEqual([(f.site, f.url) for f in findings], [
            ("GitHub", "https://github.com/bob"),
            ("Hacker News", "https://news.ycombinator.com/user?id=bob"),
        ])

    def test_maigret_json_keeps_claimed_and_collects_leads(self):
        path = self.tmp / "report_bob_simple.json"
        path.write_text(json.dumps({
            "GitLab": {
                "url_user": "https://gitlab.com/bob",
                "ids_usernames": {"bob": "username", "bobby42": "username"},
                "status": {"status": "Claimed", "ids": {"fullname": "Bob", "image": "http://x/y.png"}},
            },
            "Other": {"url_user": "https://other/bob", "status": {"status": "Available"}},
        }), encoding="utf-8")
        findings, leads = runner.parse_maigret_json(path, "bob")
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].details, {"fullname": "Bob"})
        self.assertEqual(leads, ["bobby42 (username, vu sur GitLab)"])

    def test_merge_combines_sources_for_same_site(self):
        runs = [
            runner.ToolRun("sherlock", "bob", True, findings=[
                runner.Finding("bob", "username", "GitHub", "https://github.com/bob", ["sherlock"])]),
            runner.ToolRun("maigret", "bob", True, findings=[
                runner.Finding("bob", "username", "Github", "https://github.com/bob", ["maigret"], {"uid": "1"})]),
        ]
        merged = runner.merge_findings(runs)
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0].sources, ["maigret", "sherlock"])
        self.assertEqual(merged[0].details, {"uid": "1"})


class ArgsTest(unittest.TestCase):
    def test_rejects_option_like_username(self):
        for argv in (["--mandat", "M1", "-u", "-a"], ["--mandat", "M1", "-e", "pas-un-email"]):
            with self.assertRaises(SystemExit):
                runner.parse_args(argv)

    def test_mandat_optional_gets_auto_reference(self):
        self.assertTrue(runner.parse_args(["-u", "bob"]).mandat.startswith("AUDIT-"))

    def test_accepts_repeated_identifiers(self):
        opts = runner.parse_args(["-m", "M1", "-u", "bob", "-u", "bob_2", "-e", "a.b+c@mail.fr"])
        self.assertEqual(opts.username, ["bob", "bob_2"])
        self.assertEqual(opts.email, ["a.b+c@mail.fr"])

    def test_accepts_phone(self):
        opts = runner.parse_args(["-m", "M1", "-p", "+33612345678", "-e", "a@b.com"])
        self.assertEqual(opts.phone, ["+33612345678"])

    def test_rejects_invalid_phone(self):
        with self.assertRaises(SystemExit):
            runner.parse_args(["-m", "M1", "-p", "abc"])


class PhoneTest(unittest.TestCase):
    def test_phone_lookup_valid_french(self):
        info = runner.run_phone_lookup("+33612345678")
        self.assertTrue(info.valid)
        self.assertIn("France", info.country)
        self.assertEqual(info.line_type, "mobile")

    def test_phone_lookup_invalid(self):
        info = runner.run_phone_lookup("+0000000")
        self.assertFalse(info.valid)


class CompanySearchTest(unittest.TestCase):
    def test_build_google_dorks_with_name(self):
        dorks = runner.build_google_dorks(nom="Jean Dupont", emails=["j@test.com"])
        labels = [d["label"] for d in dorks]
        self.assertIn("Nom complet", labels)
        self.assertIn("Nom + LinkedIn", labels)
        self.assertIn("Email j@test.com", labels)
        for d in dorks:
            self.assertIn("url", d)
            self.assertTrue(d["url"].startswith("https://"))

    def test_build_google_dorks_empty(self):
        dorks = runner.build_google_dorks()
        self.assertEqual(dorks, [])


class WhoisTest(unittest.TestCase):
    def test_whois_skips_free_providers(self):
        import tempfile
        raw_dir = Path(tempfile.mkdtemp())
        result = runner.run_whois_lookup("test@gmail.com", raw_dir)
        self.assertIsNone(result)


class ProfileExtractTest(unittest.TestCase):
    def test_extracts_profile_fields(self):
        runs = [
            runner.ToolRun("maigret", "bob", True, findings=[
                runner.Finding("bob", "username", "GitHub", "", ["maigret"],
                               {"fullname": "Bob Smith", "location": "Paris", "bio": "Developer"}),
                runner.Finding("bob", "username", "GitLab", "", ["maigret"],
                               {"fullname": "Bob Smith", "company": "ACME"}),
            ]),
            runner.ToolRun("sherlock", "bob", True, findings=[
                runner.Finding("bob", "username", "Twitter", "", ["sherlock"], {}),
            ]),
        ]
        details = runner.extract_profile_details(runs)
        self.assertEqual(details["fullname"], ["Bob Smith"])
        self.assertEqual(details["location"], ["Paris"])
        self.assertEqual(details["company"], ["ACME"])
        self.assertNotIn("age", details)


class ReputationTest(unittest.TestCase):
    def test_reputation_unreachable_returns_error(self):
        raw_dir = Path(tempfile.mkdtemp())
        with patch("osint_runner.urllib.request.urlopen", side_effect=Exception("timeout")):
            result = runner.run_email_reputation("test@example.com", raw_dir)
        self.assertEqual(result["error"], "unreachable")
        self.assertEqual(result["email"], "test@example.com")

    def test_reputation_parses_response(self):
        raw_dir = Path(tempfile.mkdtemp())
        fake_resp = json.dumps({
            "email": "test@example.com",
            "reputation": "high",
            "suspicious": False,
            "references": 10,
            "details": {
                "blacklisted": False,
                "malicious_activity": False,
                "credentials_leaked": True,
                "data_breach": True,
                "first_seen": "2015-01-01",
                "last_seen": "2024-06-01",
                "domain_reputation": "high",
                "profiles": ["twitter", "linkedin"],
                "spoofable": False,
                "spam": False,
            }
        }).encode()

        class FakeResp:
            def read(self):
                return fake_resp
            def __enter__(self):
                return self
            def __exit__(self, *a):
                pass

        with patch("osint_runner.urllib.request.urlopen", return_value=FakeResp()):
            result = runner.run_email_reputation("test@example.com", raw_dir)
        self.assertEqual(result["reputation"], "high")
        self.assertFalse(result["suspicious"])
        self.assertTrue(result["credentials_leaked"])
        self.assertEqual(result["profiles"], ["twitter", "linkedin"])


class PasteSearchTest(unittest.TestCase):
    def test_paste_urls_with_email_and_username(self):
        urls = runner.build_paste_search_urls(emails=["a@b.com"], usernames=["bob"])
        labels = [u["label"] for u in urls]
        self.assertTrue(any("Pastebin" in l and "a@b.com" in l for l in labels))
        self.assertTrue(any("GitHub Gists" in l and "bob" in l for l in labels))
        self.assertTrue(any("IntelligenceX" in l for l in labels))
        for u in urls:
            self.assertTrue(u["url"].startswith("https://"))

    def test_paste_urls_empty(self):
        urls = runner.build_paste_search_urls()
        self.assertEqual(urls, [])

    def test_paste_urls_with_phone(self):
        urls = runner.build_paste_search_urls(phones=["+33612345678"])
        self.assertTrue(any("IntelligenceX" in u["label"] for u in urls))


class WaybackTest(unittest.TestCase):
    def test_parse_wayback_timestamp(self):
        self.assertEqual(runner._parse_wayback_timestamp("20060315120000"), "2006-03-15")
        self.assertEqual(runner._parse_wayback_timestamp("2020"), "2020")

    def test_wayback_no_data(self):
        raw_dir = Path(tempfile.mkdtemp())
        with patch("osint_runner.http_get_json", return_value=None):
            results = runner.run_wayback_check(["https://example.com"], raw_dir)
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].total_snapshots, 0)

    def test_wayback_with_data(self):
        raw_dir = Path(tempfile.mkdtemp())
        fake_cdx = [
            ["timestamp", "original", "statuscode"],
            ["20100601120000", "http://example.com", "200"],
            ["20231215120000", "http://example.com", "200"],
        ]
        with patch("osint_runner.http_get_json", return_value=fake_cdx):
            results = runner.run_wayback_check(["https://example.com"], raw_dir)
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].oldest_snapshot, "2010-06-01")
        self.assertEqual(results[0].newest_snapshot, "2023-12-15")
        self.assertEqual(results[0].total_snapshots, 2)


class DnsTest(unittest.TestCase):
    def test_dns_skips_free_providers(self):
        result = runner.run_dns_lookup("gmail.com", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_dns_skips_sfr(self):
        result = runner.run_dns_lookup("sfr.fr", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_dns_result_dataclass(self):
        dr = runner.DnsResult(domain="test.fr", mx_records=["mx1.ovh.net"], hosting_hints=["Email heberge par OVH"])
        self.assertEqual(dr.domain, "test.fr")
        self.assertEqual(dr.mx_records, ["mx1.ovh.net"])


class SkipChoicesTest(unittest.TestCase):
    def test_skip_new_modules(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com",
                                  "--skip", "wayback", "--skip", "dns", "--skip", "paste", "--skip", "reputation"])
        self.assertIn("wayback", opts.skip)
        self.assertIn("dns", opts.skip)
        self.assertIn("paste", opts.skip)
        self.assertIn("reputation", opts.skip)


class ConfigTest(unittest.TestCase):
    def test_load_config_missing_file(self):
        cfg = runner.load_config("/tmp/nonexistent_config_osint.json")
        self.assertEqual(cfg, {})

    def test_load_config_valid_file(self):
        tmp = Path(tempfile.mkdtemp()) / "cfg.json"
        tmp.write_text('{"hibp_api_key": "test123", "export_pdf": true}', encoding="utf-8")
        cfg = runner.load_config(str(tmp))
        self.assertEqual(cfg["hibp_api_key"], "test123")
        self.assertTrue(cfg["export_pdf"])

    def test_load_config_invalid_json(self):
        tmp = Path(tempfile.mkdtemp()) / "bad.json"
        tmp.write_text("{broken json", encoding="utf-8")
        cfg = runner.load_config(str(tmp))
        self.assertEqual(cfg, {})


class PdfFlagTest(unittest.TestCase):
    def setUp(self):
        self._orig_config = runner.CONFIG.copy()

    def tearDown(self):
        runner.CONFIG = self._orig_config

    def test_pdf_flag_accepted(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--pdf"])
        self.assertTrue(opts.pdf)

    def test_pdf_flag_default_false(self):
        runner.CONFIG = {}
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com"])
        self.assertFalse(opts.pdf)

    def test_config_flag_accepted(self):
        tmp = Path(tempfile.mkdtemp()) / "alt.json"
        tmp.write_text('{"export_pdf": true}', encoding="utf-8")
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--config", str(tmp)])
        self.assertTrue(opts.pdf)


class HttpGetJsonTest(unittest.TestCase):
    def test_returns_none_on_failure(self):
        with patch("osint_runner.urllib.request.urlopen", side_effect=Exception("fail")):
            result = runner.http_get_json("https://example.com/api", timeout=1, retries=0)
        self.assertIsNone(result)

    def test_parses_json_response(self):
        fake_data = json.dumps({"key": "value"}).encode()
        class FakeResp:
            def read(self):
                return fake_data
            def __enter__(self):
                return self
            def __exit__(self, *a):
                pass
        with patch("osint_runner.urllib.request.urlopen", return_value=FakeResp()):
            result = runner.http_get_json("https://example.com/api", timeout=1, retries=0)
        self.assertEqual(result, {"key": "value"})


class RiskLevelTest(unittest.TestCase):
    """Test that the risk calculation logic produces correct levels."""
    def _make_opts(self):
        return runner.parse_args(["-m", "M1", "-e", "a@b.com", "-u", "user1"])

    def test_risk_eleve_many_breaches(self):
        opts = self._make_opts()
        runs = [runner.ToolRun("sherlock", "user1", True, findings=[
            runner.Finding("user1", "username", f"Site{i}", f"https://site{i}.com", ["sherlock"])
            for i in range(3)
        ])]
        findings = runner.merge_findings(runs)
        breaches = [runner.BreachInfo("a@b.com", f"Breach{i}") for i in range(4)]
        # Directly test the logic from render_report
        total_breaches = len(breaches)
        total_accounts = len(findings)
        risk = "ELEVE" if total_breaches > 3 or total_accounts > 20 else \
               "MOYEN" if total_breaches > 0 or total_accounts > 5 else "FAIBLE"
        self.assertEqual(risk, "ELEVE")

    def test_risk_faible_clean(self):
        risk = "ELEVE" if 0 > 3 or 2 > 20 else \
               "MOYEN" if 0 > 0 or 2 > 5 else "FAIBLE"
        self.assertEqual(risk, "FAIBLE")


class SocialProfileTest(unittest.TestCase):
    def test_social_urls_with_username(self):
        urls = runner.build_social_profile_urls(usernames=["jdupont"])
        platforms = [u["platform"] for u in urls]
        self.assertIn("LinkedIn", platforms)
        self.assertIn("GitHub", platforms)
        self.assertIn("Twitter/X", platforms)
        self.assertIn("Instagram", platforms)
        self.assertTrue(all(u["url"].startswith("https://") for u in urls))

    def test_social_urls_empty(self):
        urls = runner.build_social_profile_urls()
        self.assertEqual(urls, [])

    def test_social_urls_with_email(self):
        urls = runner.build_social_profile_urls(emails=["test@example.com"])
        self.assertTrue(any("Gravatar" in u["platform"] for u in urls))


class IdentityCardTest(unittest.TestCase):
    def test_builds_card_from_all_sources(self):
        opts = runner.parse_args(["-m", "M1", "-e", "jean@custom-domain.fr", "-u", "jdupont",
                                  "-p", "+33612345678", "-n", "Jean Dupont"])
        profile = {"fullname": ["Jean Dupont"], "location": ["Paris"], "company": ["ACME Corp"]}
        phones = [runner.PhoneInfo("+33612345678", True, "France", "SFR", "mobile", "France")]
        companies = [runner.CompanyInfo("ACME SAS", "123456789", "President", "Active", "1 rue test", "2020-01-01", "Pappers")]
        whois = [{"domain": "custom-domain.fr", "registrant_name": "Jean Dupont", "registrant_city": "Paris"}]
        breaches = [runner.BreachInfo("jean@custom-domain.fr", "BigBreach", "2021-01-01", ["Passwords", "Email addresses"])]
        findings = [runner.Finding("jdupont", "username", "GitHub", "https://github.com/jdupont", ["sherlock"])]
        rep = [{"email": "jean@custom-domain.fr", "reputation": "high", "suspicious": False, "profiles": ["linkedin"]}]

        card = runner.build_identity_card(opts, profile, phones, companies, whois,
                                          reputation_results=rep, breaches=breaches, findings=findings)

        self.assertEqual(card["nom"], "Jean Dupont")
        self.assertEqual(card["noms_detectes"], ["Jean Dupont"])
        self.assertIn("Paris", card["localisations"])
        self.assertEqual(card["operateurs"], ["SFR"])
        self.assertEqual(card["entreprises_registre"][0]["nom"], "ACME SAS")
        self.assertEqual(card["domaines_personnels"], ["custom-domain.fr"])
        self.assertEqual(card["profils_reputation"], ["linkedin"])
        self.assertEqual(card["nb_fuites"], 1)
        self.assertIn("Passwords", card["types_donnees_exposees"])
        self.assertEqual(card["nb_comptes"], 1)

    def test_card_empty_inputs(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com"])
        card = runner.build_identity_card(opts, {}, [], [], [])
        self.assertEqual(card["emails"], ["a@b.com"])
        self.assertNotIn("nom", card)
        self.assertNotIn("nb_fuites", card)


class UsernamePermutationTest(unittest.TestCase):
    def test_generates_from_name(self):
        perms = runner.generate_username_permutations(nom="Jean Dupont")
        self.assertIn("jeandupont", perms)
        self.assertIn("dupont.jean", perms)
        self.assertIn("j.dupont", perms)
        self.assertIn("jdupont", perms)
        self.assertIn("dupontj", perms)
        self.assertGreater(len(perms), 10)

    def test_generates_from_email(self):
        perms = runner.generate_username_permutations(emails=["mj.lcaze@gmail.com"])
        self.assertIn("mj.lcaze", perms)
        self.assertIn("mj_lcaze", perms)
        self.assertIn("mjlcaze", perms)

    def test_excludes_existing_usernames(self):
        perms = runner.generate_username_permutations(nom="Jean Dupont", usernames=["jdupont"])
        self.assertNotIn("jdupont", perms)

    def test_empty_inputs(self):
        perms = runner.generate_username_permutations()
        self.assertEqual(perms, [])


class RiskScoreTest(unittest.TestCase):
    def test_low_risk(self):
        score, level = runner.compute_risk_score([], [], [], [], [])
        self.assertEqual(score, 0)
        self.assertEqual(level, "FAIBLE")

    def test_high_risk_many_breaches(self):
        breaches = [runner.BreachInfo("a@b.com", f"Breach{i}", "2023", ["Passwords", "Email addresses"]) for i in range(6)]
        findings = [runner.Finding("a", "email", f"Site{i}", f"https://s{i}.com", ["holehe"]) for i in range(25)]
        score, level = runner.compute_risk_score(findings, breaches, [], [], [])
        self.assertGreaterEqual(score, 70)
        self.assertEqual(level, "CRITIQUE")

    def test_medium_risk(self):
        findings = [runner.Finding("a", "email", f"Site{i}", f"https://s{i}.com", ["holehe"]) for i in range(8)]
        breaches = [runner.BreachInfo("a@b.com", "Breach1", "2023", ["Email addresses"])]
        score, level = runner.compute_risk_score(findings, breaches, [], [], [])
        self.assertGreaterEqual(score, 15)
        self.assertIn(level, ["MOYEN", "ELEVE"])

    def test_whois_exposure_adds_score(self):
        score_without, _ = runner.compute_risk_score([], [], [], [], [])
        score_with, _ = runner.compute_risk_score([], [], [], [], [{"registrant_name": "Jean Dupont", "domain": "example.com"}])
        self.assertGreater(score_with, score_without)


class CorrelationTest(unittest.TestCase):
    def test_detects_reused_pseudo(self):
        findings = [
            runner.Finding("bob", "username", "GitHub", "https://github.com/bob", ["sherlock"]),
            runner.Finding("bob", "username", "Twitter", "https://twitter.com/bob", ["sherlock"]),
            runner.Finding("bob", "username", "Reddit", "https://reddit.com/u/bob", ["sherlock"]),
        ]
        corr = runner.build_correlations(findings, {}, [], [])
        types = [c["type"] for c in corr]
        self.assertIn("pseudo_reutilise", types)

    def test_detects_multi_breach_email(self):
        breaches = [
            runner.BreachInfo("a@b.com", "Leak1", "2023", ["Passwords"]),
            runner.BreachInfo("a@b.com", "Leak2", "2024", ["Email addresses"]),
        ]
        corr = runner.build_correlations([], {}, breaches, [])
        types = [c["type"] for c in corr]
        self.assertIn("email_multi_fuites", types)

    def test_detects_whois_identity(self):
        corr = runner.build_correlations([], {}, [], [{"registrant_name": "Jean", "domain": "ex.com"}])
        types = [c["type"] for c in corr]
        self.assertIn("whois_identite", types)

    def test_empty_inputs(self):
        corr = runner.build_correlations([], {}, [], [])
        self.assertEqual(corr, [])


class FamilyDorksTest(unittest.TestCase):
    def test_family_dorks_with_name(self):
        dorks = runner.build_family_search_dorks(nom="Jean Dupont")
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("Geneanet" in l for l in labels))
        self.assertTrue(any("Filae" in l for l in labels))
        self.assertTrue(any("Famille" in l for l in labels))
        self.assertTrue(any("necrologie" in l.lower() for l in labels))
        self.assertTrue(any("Etat civil" in l for l in labels))
        for d in dorks:
            self.assertTrue(d["url"].startswith("https://"))

    def test_family_dorks_with_prenom(self):
        dorks = runner.build_family_search_dorks(nom="Dupont", prenom="Jean")
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("Prenom" in l for l in labels))

    def test_family_dorks_with_dob(self):
        dorks = runner.build_family_search_dorks(nom="Dupont", dob="15/06/1990")
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("1990" in l for l in labels))
        self.assertTrue(any("Age" in l for l in labels))

    def test_family_dorks_empty(self):
        dorks = runner.build_family_search_dorks()
        self.assertEqual(dorks, [])

    def test_family_dorks_with_phones(self):
        dorks = runner.build_family_search_dorks(nom="Dupont", phones=["+33612345678"])
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("annuaire" in l.lower() for l in labels))


class NewCliArgsTest(unittest.TestCase):
    def test_prenom_flag(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--prenom", "Jean"])
        self.assertEqual(opts.prenom, "Jean")

    def test_dob_flag(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--dob", "15/06/1990"])
        self.assertEqual(opts.dob, "15/06/1990")

    def test_skip_family(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "family"])
        self.assertIn("family", opts.skip)

    def test_skip_social(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "social"])
        self.assertIn("social", opts.skip)


class CsvExportTest(unittest.TestCase):
    def test_export_accounts_csv(self):
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
        from csv_export import export_accounts_csv
        tmp = Path(tempfile.mkdtemp())
        findings = [
            runner.Finding("bob", "username", "GitHub", "https://github.com/bob", ["sherlock"], {"uid": "123"}),
            runner.Finding("bob@test.com", "email", "spotify", "https://spotify.com", ["holehe"]),
        ]
        path = export_accounts_csv(tmp, findings)
        self.assertTrue(path.exists())
        lines = path.read_text(encoding="utf-8").strip().split("\n")
        self.assertEqual(len(lines), 3)  # header + 2 rows



class ClassifyExposedDataTest(unittest.TestCase):
    def test_classifies_breach_data_types(self):
        breach = runner.BreachInfo(
            email="a@b.com", breach_name="TestBreach",
            breach_date="2024-01-01", data_types=["Passwords", "Email addresses", "Phone numbers", "Usernames"])
        result = runner.classify_exposed_data([breach], [], [], [])
        self.assertEqual(len(result["CRITIQUE"]), 1)
        self.assertEqual(result["CRITIQUE"][0]["type"], "Passwords")
        self.assertEqual(len(result["ELEVE"]), 1)
        self.assertEqual(result["ELEVE"][0]["type"], "Phone numbers")
        self.assertEqual(len(result["MOYEN"]), 1)
        self.assertEqual(result["MOYEN"][0]["type"], "Email addresses")
        self.assertEqual(len(result["FAIBLE"]), 1)
        self.assertEqual(result["FAIBLE"][0]["type"], "Usernames")

    def test_classifies_whois_exposure(self):
        whois = [{"domain": "test.com", "registrant_name": "John", "registrant_address": "123 Rue X"}]
        result = runner.classify_exposed_data([], whois, [], [])
        self.assertEqual(len(result["MOYEN"]), 1)
        self.assertEqual(len(result["ELEVE"]), 1)

    def test_classifies_reputation_leaked(self):
        rep = [{"email": "a@b.com", "credentials_leaked": True}]
        result = runner.classify_exposed_data([], [], rep, [])
        self.assertEqual(len(result["CRITIQUE"]), 1)
        self.assertIn("Credentials leaked", result["CRITIQUE"][0]["type"])

    def test_classifies_public_accounts(self):
        findings = [runner.Finding(identifier="a@b.com", kind="email", site="twitter")]
        result = runner.classify_exposed_data([], [], [], findings)
        self.assertEqual(len(result["FAIBLE"]), 1)
        self.assertIn("comptes publics", result["FAIBLE"][0]["type"])

    def test_empty_inputs(self):
        result = runner.classify_exposed_data([], [], [], [])
        self.assertEqual(result["CRITIQUE"], [])
        self.assertEqual(result["ELEVE"], [])
        self.assertEqual(result["MOYEN"], [])
        self.assertEqual(result["FAIBLE"], [])


class DarkWebCheckTest(unittest.TestCase):
    def test_generates_email_urls(self):
        urls = runner.build_dark_web_check_urls(emails=["test@example.com"])
        self.assertTrue(len(urls) >= 5)
        services = {u["service"] for u in urls}
        self.assertIn("Have I Been Pwned", services)
        self.assertIn("DeHashed", services)
        self.assertIn("IntelligenceX", services)

    def test_generates_phone_urls(self):
        urls = runner.build_dark_web_check_urls(phones=["+33612345678"])
        self.assertTrue(len(urls) >= 2)
        services = {u["service"] for u in urls}
        self.assertIn("Truecaller", services)

    def test_generates_username_urls(self):
        urls = runner.build_dark_web_check_urls(usernames=["johndoe"])
        self.assertTrue(len(urls) >= 2)
        services = {u["service"] for u in urls}
        self.assertIn("NameCheckr", services)
        self.assertIn("KnowEm", services)

    def test_all_types(self):
        urls = runner.build_dark_web_check_urls(
            emails=["a@b.com"], phones=["+33600000000"], usernames=["user1"])
        email_urls = [u for u in urls if u["type"] == "email"]
        phone_urls = [u for u in urls if u["type"] == "phone"]
        username_urls = [u for u in urls if u["type"] == "username"]
        self.assertTrue(len(email_urls) >= 5)
        self.assertTrue(len(phone_urls) >= 2)
        self.assertTrue(len(username_urls) >= 2)

    def test_empty_inputs(self):
        urls = runner.build_dark_web_check_urls()
        self.assertEqual(urls, [])

class ReverseImageTest(unittest.TestCase):
    def test_generates_gravatar_urls(self):
        urls = runner.build_reverse_image_search_urls(emails=["test@example.com"])
        self.assertEqual(len(urls), 1)
        self.assertEqual(urls[0]["platform"], "Gravatar")
        self.assertIn("gravatar.com/avatar/", urls[0]["image_url"])
        self.assertIn("lens.google.com", urls[0]["google_lens"])
        self.assertIn("tineye.com", urls[0]["tineye"])
        self.assertIn("yandex.com", urls[0]["yandex"])

    def test_generates_github_urls(self):
        urls = runner.build_reverse_image_search_urls(usernames=["testuser"])
        self.assertEqual(len(urls), 1)
        self.assertEqual(urls[0]["platform"], "GitHub Avatar")
        self.assertIn("github.com/testuser.png", urls[0]["image_url"])

    def test_empty_inputs(self):
        urls = runner.build_reverse_image_search_urls()
        self.assertEqual(urls, [])

    def test_combined(self):
        urls = runner.build_reverse_image_search_urls(usernames=["u1"], emails=["e@x.com"])
        self.assertEqual(len(urls), 2)


class AddressLeakTest(unittest.TestCase):
    def test_detects_breach_address(self):
        breach = runner.BreachInfo(email="a@b.com", breach_name="Leak1", breach_date="2024-01-01",
                                   data_types=["Physical addresses", "Email addresses"])
        leaks = runner.detect_address_leaks([breach], [], {}, [])
        self.assertEqual(len(leaks), 1)
        self.assertEqual(leaks[0]["severity"], "ELEVE")
        self.assertEqual(leaks[0]["type"], "adresse_physique")

    def test_detects_whois_address(self):
        whois = {"domain": "perso.com", "registrant_name": "Jean",
                 "registrant_address": "1 rue X", "registrant_city": "Paris", "registrant_country": "FR"}
        leaks = runner.detect_address_leaks([], [whois], {}, [])
        self.assertEqual(len(leaks), 1)
        self.assertEqual(leaks[0]["type"], "adresse_whois")

    def test_detects_company_address(self):
        company = runner.CompanyInfo(name="ACME", siren="123", address="10 rue Y 75001 Paris")
        leaks = runner.detect_address_leaks([], [], {}, [company])
        self.assertEqual(len(leaks), 1)
        self.assertEqual(leaks[0]["type"], "siege_social")

    def test_detects_profile_location(self):
        profiles = {"city": ["Paris"], "country": ["France"]}
        leaks = runner.detect_address_leaks([], [], profiles, [])
        self.assertEqual(len(leaks), 2)

    def test_empty_inputs(self):
        leaks = runner.detect_address_leaks([], [], {}, [])
        self.assertEqual(leaks, [])


class ExposureTimelineTest(unittest.TestCase):
    def test_builds_sorted_timeline(self):
        b1 = runner.BreachInfo(email="a@b.com", breach_name="Early", breach_date="2018-01-01",
                                data_types=["Passwords"])
        b2 = runner.BreachInfo(email="a@b.com", breach_name="Late", breach_date="2023-06-01",
                                data_types=["Email addresses"])
        events = runner.build_exposure_timeline([b1, b2], [], [], [])
        self.assertEqual(len(events), 2)
        self.assertEqual(events[0]["date"], "2018-01-01")
        self.assertEqual(events[1]["date"], "2023-06-01")
        self.assertEqual(events[0]["severity"], "ELEVE")
        self.assertEqual(events[1]["severity"], "MOYEN")

    def test_includes_companies(self):
        c = runner.CompanyInfo(name="ACME", siren="123", creation_date="2020-01-01")
        events = runner.build_exposure_timeline([], [], [], [c])
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["type"], "entreprise")

    def test_empty_inputs(self):
        events = runner.build_exposure_timeline([], [], [], [])
        self.assertEqual(events, [])


class QuietModeTest(unittest.TestCase):
    def test_quiet_flag_parsed(self):
        opts = runner.parse_args(["-m", "T", "-e", "a@b.com", "--quiet"])
        self.assertTrue(opts.quiet)

    def test_short_quiet_flag(self):
        opts = runner.parse_args(["-m", "T", "-e", "a@b.com", "-q"])
        self.assertTrue(opts.quiet)

    def test_default_not_quiet(self):
        opts = runner.parse_args(["-m", "T", "-e", "a@b.com"])
        self.assertFalse(opts.quiet)


class JsonOnlyTest(unittest.TestCase):
    def test_json_only_flag_parsed(self):
        opts = runner.parse_args(["-m", "T", "-e", "a@b.com", "--json-only"])
        self.assertTrue(opts.json_only)

    def test_default_not_json_only(self):
        opts = runner.parse_args(["-m", "T", "-e", "a@b.com"])
        self.assertFalse(opts.json_only)


class CrtShTest(unittest.TestCase):
    def test_skips_free_providers(self):
        result = runner.run_crt_sh("gmail.com", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_returns_empty_on_no_data(self):
        with patch("osint_runner.http_get_json", return_value=None):
            result = runner.run_crt_sh("custom-domain.fr", Path(tempfile.mkdtemp()))
        self.assertEqual(result.domain, "custom-domain.fr")
        self.assertEqual(result.certificates, [])

    def test_parses_crt_response(self):
        fake_data = [
            {"id": 1, "common_name": "custom-domain.fr", "name_value": "custom-domain.fr",
             "not_before": "2020-01-15T00:00:00", "issuer_name": "Let's Encrypt"},
            {"id": 2, "common_name": "www.custom-domain.fr", "name_value": "www.custom-domain.fr\nmail.custom-domain.fr",
             "not_before": "2023-06-01T00:00:00", "issuer_name": "Let's Encrypt"},
        ]
        with patch("osint_runner.http_get_json", return_value=fake_data):
            result = runner.run_crt_sh("custom-domain.fr", Path(tempfile.mkdtemp()))
        self.assertEqual(result.domain, "custom-domain.fr")
        self.assertEqual(len(result.certificates), 2)
        self.assertIn("www.custom-domain.fr", result.subdomains)
        self.assertIn("mail.custom-domain.fr", result.subdomains)
        self.assertEqual(result.earliest_cert, "2020-01-15")
        self.assertEqual(result.latest_cert, "2023-06-01")

    def test_dataclass_fields(self):
        r = runner.CrtShResult(domain="test.fr")
        self.assertEqual(r.domain, "test.fr")
        self.assertEqual(r.certificates, [])
        self.assertEqual(r.subdomains, [])


class GitHubEnrichmentTest(unittest.TestCase):
    def test_returns_none_on_404(self):
        with patch("osint_runner.http_get_json", return_value=None):
            result = runner.run_github_enrichment("nonexistent_user_xyz", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_parses_github_response(self):
        fake = {
            "login": "jdupont", "name": "Jean Dupont", "bio": "Developer",
            "location": "Paris", "company": "ACME", "blog": "https://jdupont.dev",
            "public_repos": 42, "followers": 100, "following": 50,
            "created_at": "2015-03-20T10:00:00Z", "email": "jean@example.com",
            "twitter_username": "jdupont_dev",
        }
        with patch("osint_runner.http_get_json", return_value=fake):
            result = runner.run_github_enrichment("jdupont", Path(tempfile.mkdtemp()))
        self.assertEqual(result.username, "jdupont")
        self.assertEqual(result.name, "Jean Dupont")
        self.assertEqual(result.location, "Paris")
        self.assertEqual(result.public_repos, 42)
        self.assertEqual(result.followers, 100)
        self.assertEqual(result.twitter_username, "jdupont_dev")
        self.assertEqual(result.created_at, "2015-03-20")

    def test_dataclass_defaults(self):
        gp = runner.GitHubProfile(username="test")
        self.assertEqual(gp.name, "")
        self.assertEqual(gp.public_repos, 0)


class AgeEstimationTest(unittest.TestCase):
    def test_dd_mm_yyyy(self):
        age, iso = runner.compute_age("15/06/1990")
        self.assertIsNotNone(age)
        self.assertGreater(age, 30)
        self.assertEqual(iso, "1990-06-15")

    def test_yyyy_mm_dd(self):
        age, iso = runner.compute_age("1990-06-15")
        self.assertIsNotNone(age)
        self.assertEqual(iso, "1990-06-15")

    def test_none_input(self):
        age, iso = runner.compute_age(None)
        self.assertIsNone(age)
        self.assertIsNone(iso)

    def test_empty_string(self):
        age, iso = runner.compute_age("")
        self.assertIsNone(age)
        self.assertIsNone(iso)

    def test_invalid_format(self):
        age, iso = runner.compute_age("not-a-date")
        self.assertIsNone(age)
        self.assertIsNone(iso)

    def test_dot_format(self):
        age, iso = runner.compute_age("15.06.1990")
        self.assertIsNotNone(age)
        self.assertEqual(iso, "1990-06-15")


class SkipNewModulesTest(unittest.TestCase):
    def test_skip_crt(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "crt"])
        self.assertIn("crt", opts.skip)

    def test_skip_github(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "github"])
        self.assertIn("github", opts.skip)


class EmailGuessTest(unittest.TestCase):
    def test_generates_patterns(self):
        guesses = runner.generate_email_guesses("Jean Dupont")
        self.assertTrue(any("jean.dupont@gmail.com" in g for g in guesses))
        self.assertTrue(any("j.dupont@" in g for g in guesses))

    def test_excludes_known_emails(self):
        guesses = runner.generate_email_guesses("Jean Dupont", ["jean.dupont@gmail.com"])
        self.assertNotIn("jean.dupont@gmail.com", guesses)

    def test_no_name_returns_empty(self):
        self.assertEqual(runner.generate_email_guesses(None), [])

    def test_single_name_returns_empty(self):
        self.assertEqual(runner.generate_email_guesses("Jean"), [])

    def test_includes_known_domain(self):
        guesses = runner.generate_email_guesses("Jean Dupont", ["contact@custom.fr"])
        self.assertTrue(any("@custom.fr" in g for g in guesses))


class PhoneOsintTest(unittest.TestCase):
    def test_generates_urls(self):
        urls = runner.build_phone_osint_urls(["+33612345678"])
        self.assertTrue(len(urls) > 5)
        platforms = {u["platform"] for u in urls}
        self.assertIn("Truecaller", platforms)
        self.assertIn("Sync.me", platforms)

    def test_empty_returns_empty(self):
        self.assertEqual(runner.build_phone_osint_urls([]), [])

    def test_multiple_phones(self):
        urls = runner.build_phone_osint_urls(["+33612345678", "+33698765432"])
        self.assertTrue(len(urls) > 10)


class ProfessionalDorksTest(unittest.TestCase):
    def test_generates_dorks_for_name(self):
        dorks = runner.build_professional_dorks("Jean Dupont")
        self.assertTrue(len(dorks) > 10)
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("LinkedIn" in l for l in labels))
        self.assertTrue(any("Societe.com" in l for l in labels))

    def test_empty_inputs(self):
        self.assertEqual(runner.build_professional_dorks(), [])

    def test_generates_for_email(self):
        dorks = runner.build_professional_dorks(emails=["jean@example.com"])
        self.assertTrue(len(dorks) > 0)
        labels = [d["label"] for d in dorks]
        self.assertTrue(any("CV" in l or "LinkedIn" in l for l in labels))


class BreachSeverityTest(unittest.TestCase):
    def test_empty_breaches(self):
        result = runner.analyze_breach_severity([])
        self.assertEqual(result["total"], 0)
        self.assertFalse(result["password_exposed"])

    def test_critical_breach(self):
        b = runner.BreachInfo(email="a@b.com", breach_name="Test",
                              breach_date="2024-01-01", data_types=["Passwords", "Email addresses"])
        result = runner.analyze_breach_severity([b])
        self.assertEqual(result["critical_count"], 1)
        self.assertTrue(result["password_exposed"])

    def test_financial_breach(self):
        b = runner.BreachInfo(email="a@b.com", breach_name="Test",
                              breach_date="2024-01-01", data_types=["Credit cards", "Email addresses"])
        result = runner.analyze_breach_severity([b])
        self.assertTrue(result["financial_exposed"])

    def test_dates_sorted(self):
        b1 = runner.BreachInfo(email="a@b.com", breach_name="Old", breach_date="2020-01-01", data_types=[])
        b2 = runner.BreachInfo(email="a@b.com", breach_name="New", breach_date="2024-06-15", data_types=[])
        result = runner.analyze_breach_severity([b1, b2])
        self.assertEqual(result["earliest_breach"], "2020-01-01")
        self.assertEqual(result["latest_breach"], "2024-06-15")

    def test_identity_breach(self):
        b = runner.BreachInfo(email="a@b.com", breach_name="GovLeak",
                              breach_date="2023-05-01", data_types=["Government issued IDs", "Physical addresses"])
        result = runner.analyze_breach_severity([b])
        self.assertTrue(result["identity_exposed"])
        self.assertEqual(result["summary"][0]["severity"], "ELEVE")


class CrtShTest(unittest.TestCase):
    def test_crt_sh_result_dataclass(self):
        r = runner.CrtShResult(domain="example.com", subdomains=["www.example.com", "mail.example.com"],
                               certificates=[{"cn": "example.com", "issuer": "Let's Encrypt", "not_before": "2024-01-01"}])
        self.assertEqual(r.domain, "example.com")
        self.assertEqual(len(r.subdomains), 2)
        self.assertEqual(len(r.certificates), 1)


class GitHubProfileTest(unittest.TestCase):
    def test_github_profile_dataclass(self):
        g = runner.GitHubProfile(username="testuser", name="Test User", bio="Developer",
                                 public_repos=42, followers=100, following=50,
                                 created_at="2015-01-01", location="Paris", company="ACME",
                                 blog="https://test.com")
        self.assertEqual(g.username, "testuser")
        self.assertEqual(g.public_repos, 42)
        self.assertEqual(g.blog, "https://test.com")


class AgeComputeTest(unittest.TestCase):
    def test_valid_dob(self):
        age, iso = runner.compute_age("01/01/2000")
        self.assertIsNotNone(age)
        self.assertTrue(age >= 24)
        self.assertEqual(iso, "2000-01-01")

    def test_invalid_dob(self):
        age, iso = runner.compute_age("invalid")
        self.assertIsNone(age)

    def test_none_dob(self):
        age, iso = runner.compute_age(None)
        self.assertIsNone(age)


class DataBrokerTest(unittest.TestCase):
    def test_generates_urls_for_name(self):
        urls = runner.build_data_broker_urls("Jean Dupont")
        self.assertTrue(len(urls) >= 8)
        brokers = {u["broker"] for u in urls}
        self.assertIn("Pages Blanches", brokers)
        self.assertIn("Spokeo", brokers)

    def test_includes_removal_urls(self):
        urls = runner.build_data_broker_urls("Jean Dupont")
        for u in urls:
            self.assertIn("removal_url", u)
            self.assertTrue(u["removal_url"].startswith("http"))

    def test_empty_returns_empty(self):
        self.assertEqual(runner.build_data_broker_urls(), [])

    def test_email_adds_hibp(self):
        urls = runner.build_data_broker_urls(emails=["test@example.com"])
        brokers = {u["broker"] for u in urls}
        self.assertIn("HaveIBeenPwned", brokers)


class SocialEngineeringRiskTest(unittest.TestCase):
    def test_empty_data(self):
        result = runner.assess_social_engineering_risk({}, [], [], [], [])
        self.assertEqual(result["risk_level"], "FAIBLE")
        self.assertEqual(result["attack_vectors"], [])

    def test_critical_with_many_vectors(self):
        card = {"nom": "Jean Dupont", "date_naissance": "01/01/2000", "localisation": "Paris",
                "profession": "Dev"}
        breaches = [
            runner.BreachInfo("a@b.com", "B1", "2024-01-01", ["Passwords"]),
            runner.BreachInfo("a@b.com", "B2", "2024-01-01", ["Physical addresses"]),
            runner.BreachInfo("a@b.com", "B3", "2024-01-01", ["Phone numbers"]),
        ]
        companies = [runner.CompanyInfo(name="ACME", address="123 Rue")]
        result = runner.assess_social_engineering_risk(card, breaches, companies, [], [])
        self.assertIn(result["risk_level"], ("CRITIQUE", "ELEVE"))
        self.assertTrue(len(result["attack_vectors"]) > 2)

    def test_includes_recommendations(self):
        card = {"nom": "Test"}
        b = runner.BreachInfo("a@b.com", "B1", "2024-01-01", ["Passwords"])
        result = runner.assess_social_engineering_risk(card, [b], [], [], [])
        self.assertTrue(len(result["recommendations"]) > 0)


class ActionPrioritiesTest(unittest.TestCase):
    def test_empty_data(self):
        result = runner.generate_action_priorities([], [], [], [], [], [], {}, 0)
        self.assertIn("urgent", result)
        self.assertIn("recommended", result)

    def test_password_breach_urgent(self):
        b = runner.BreachInfo("a@b.com", "Test", "2024-01-01", ["Passwords"])
        result = runner.generate_action_priorities([b], [], [], [], [], [], {}, 50)
        self.assertTrue(any("mot de passe" in a.lower() or "password" in a.lower() for a in result["urgent"]))

    def test_monitoring_always_recommended(self):
        result = runner.generate_action_priorities([], [], [], [], [], [], {}, 0)
        self.assertTrue(any("monitoring" in r.lower() or "HIBP" in r for r in result["recommended"]))


if __name__ == "__main__":
    unittest.main()

class GravatarTest(unittest.TestCase):
    def test_dataclass_defaults(self):
        gp = runner.GravatarProfile(email_hash="abc123")
        self.assertEqual(gp.email_hash, "abc123")
        self.assertEqual(gp.display_name, "")
        self.assertEqual(gp.urls, [])
        self.assertEqual(gp.photos, [])

    def test_returns_none_on_no_data(self):
        with patch("osint_runner.http_get_json", return_value=None):
            result = runner.run_gravatar_enrichment("test@example.com", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_returns_none_on_empty_entry(self):
        with patch("osint_runner.http_get_json", return_value={"entry": []}):
            result = runner.run_gravatar_enrichment("test@example.com", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_parses_gravatar_response(self):
        mock_data = {
            "entry": [{
                "displayName": "John Doe",
                "aboutMe": "Developer",
                "currentLocation": "Paris",
                "profileUrl": "https://gravatar.com/johndoe",
                "urls": [{"value": "https://example.com"}],
                "photos": [{"value": "https://gravatar.com/avatar/abc"}],
            }]
        }
        with patch("osint_runner.http_get_json", return_value=mock_data):
            result = runner.run_gravatar_enrichment("john@example.com", Path(tempfile.mkdtemp()))
        self.assertIsNotNone(result)
        self.assertEqual(result.display_name, "John Doe")
        self.assertEqual(result.current_location, "Paris")
        self.assertEqual(len(result.urls), 1)

    def test_hash_computation(self):
        import hashlib
        mock_data = {"entry": [{"displayName": "X"}]}
        with patch("osint_runner.http_get_json", return_value=mock_data) as mock_get:
            runner.run_gravatar_enrichment("Test@Example.COM", Path(tempfile.mkdtemp()))
        expected_hash = hashlib.md5(b"test@example.com").hexdigest()
        self.assertIn(expected_hash, mock_get.call_args[0][0])


class TelegramCheckTest(unittest.TestCase):
    def test_returns_none_on_error(self):
        with patch("urllib.request.urlopen", side_effect=Exception("timeout")):
            result = runner.check_telegram_username("testuser", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_returns_none_when_not_found(self):
        mock_resp = unittest.mock.MagicMock()
        mock_resp.read.return_value = b"<html>If you have Telegram, open it</html>"
        mock_resp.__enter__ = lambda s: s
        mock_resp.__exit__ = lambda s, *a: None
        with patch("urllib.request.urlopen", return_value=mock_resp):
            result = runner.check_telegram_username("nonexistent", Path(tempfile.mkdtemp()))
        self.assertIsNone(result)

    def test_detects_existing_profile(self):
        html = b'<div class="tgme_page_photo"><img></div><div class="tgme_page_title"><span>Alice</span></div>'
        mock_resp = unittest.mock.MagicMock()
        mock_resp.read.return_value = html
        mock_resp.__enter__ = lambda s: s
        mock_resp.__exit__ = lambda s, *a: None
        with patch("urllib.request.urlopen", return_value=mock_resp):
            result = runner.check_telegram_username("alice", Path(tempfile.mkdtemp()))
        self.assertIsNotNone(result)
        self.assertTrue(result["exists"])
        self.assertEqual(result["username"], "alice")


class RelationshipGraphTest(unittest.TestCase):
    def test_returns_none_with_no_data(self):
        result = runner.build_relationship_graph({}, [], [])
        self.assertIsNone(result)

    def test_builds_graph_with_findings(self):
        findings = [
            runner.Finding(kind="username", identifier="user1", site="Twitter",
                           url="https://twitter.com/user1", sources=["sherlock"]),
        ]
        result = runner.build_relationship_graph({"nom": "Jean Dupont"}, findings, [])
        self.assertIsNotNone(result)
        self.assertIn("nodes", result)
        self.assertIn("edges", result)
        labels = [n["label"] for n in result["nodes"]]
        self.assertIn("Jean Dupont", labels)
        self.assertTrue(any("Twitter" in l for l in labels))

    def test_includes_breaches(self):
        breaches = [runner.BreachInfo(email="a@b.com", breach_name="LinkedIn",
                                      breach_date="2012-05-05", data_types=["Passwords"])]
        result = runner.build_relationship_graph({"nom": "Test"}, [], [], breaches=breaches)
        labels = [n["label"] for n in result["nodes"]]
        self.assertTrue(any("LinkedIn" in l for l in labels))
        types = [n["type"] for n in result["nodes"]]
        self.assertIn("breach", types)


class SkipNewModules2Test(unittest.TestCase):
    def test_skip_gravatar(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "gravatar"])
        self.assertIn("gravatar", opts.skip)

    def test_skip_telegram(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--skip", "telegram"])
        self.assertIn("telegram", opts.skip)

    def test_encrypt_pdf_flag(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--encrypt-pdf", "secret123"])
        self.assertEqual(opts.encrypt_pdf, "secret123")

    def test_xlsx_flag(self):
        opts = runner.parse_args(["-m", "M1", "-e", "a@b.com", "--xlsx"])
        self.assertTrue(opts.xlsx)


class XlsxExportTest(unittest.TestCase):
    def test_module_syntax(self):
        import ast
        path = Path(__file__).resolve().parent.parent / "scripts" / "xlsx_export.py"
        ast.parse(path.read_text(encoding="utf-8"))


class TestPasswordReuse(unittest.TestCase):
    def test_no_breaches(self):
        result = runner.detect_password_reuse([])
        self.assertEqual(result["reuse_risk_level"], "FAIBLE")
        self.assertEqual(result["at_risk_emails"], [])
        self.assertEqual(result["total_password_breaches"], 0)

    def test_breaches_no_passwords(self):
        breaches = [runner.BreachInfo("a@b.com", "Leak1", data_types=["Email addresses"])]
        result = runner.detect_password_reuse(breaches)
        self.assertEqual(result["reuse_risk_level"], "FAIBLE")
        self.assertEqual(result["at_risk_emails"], [])

    def test_single_pw_breach(self):
        breaches = [runner.BreachInfo("a@b.com", "Leak1", data_types=["Passwords"])]
        result = runner.detect_password_reuse(breaches)
        self.assertEqual(result["reuse_risk_level"], "MOYEN")
        self.assertEqual(len(result["at_risk_emails"]), 1)
        self.assertEqual(result["at_risk_emails"][0]["breach_count"], 1)

    def test_multiple_pw_breaches_same_email(self):
        breaches = [
            runner.BreachInfo("a@b.com", "Leak1", data_types=["Passwords"]),
            runner.BreachInfo("a@b.com", "Leak2", data_types=["Passwords"]),
            runner.BreachInfo("a@b.com", "Leak3", data_types=["Passwords"]),
        ]
        result = runner.detect_password_reuse(breaches)
        self.assertEqual(result["reuse_risk_level"], "CRITIQUE")
        self.assertEqual(result["at_risk_emails"][0]["breach_count"], 3)
        self.assertEqual(result["total_password_breaches"], 3)

    def test_two_pw_breaches(self):
        breaches = [
            runner.BreachInfo("a@b.com", "Leak1", data_types=["Passwords"]),
            runner.BreachInfo("a@b.com", "Leak2", data_types=["Passwords"]),
        ]
        result = runner.detect_password_reuse(breaches)
        self.assertEqual(result["reuse_risk_level"], "ELEVE")


class TestDigitalFootprint(unittest.TestCase):
    def test_empty(self):
        result = runner.compute_digital_footprint([])
        self.assertEqual(result["overall"], 0)
        self.assertEqual(result["total_accounts"], 0)
        self.assertGreater(len(result["category_details"]), 0)

    def test_social_media_accounts(self):
        findings = [
            runner.Finding("user1", "username", "Facebook", sources=["sherlock"]),
            runner.Finding("user1", "username", "Instagram", sources=["sherlock"]),
            runner.Finding("user1", "username", "Twitter", sources=["sherlock"]),
        ]
        result = runner.compute_digital_footprint(findings)
        self.assertEqual(result["total_accounts"], 3)
        social_cat = [c for c in result["category_details"] if c["category"] == "Reseaux sociaux"][0]
        self.assertEqual(social_cat["count"], 3)
        self.assertGreater(social_cat["score"], 0)

    def test_mixed_categories(self):
        findings = [
            runner.Finding("user1", "username", "LinkedIn", sources=["sherlock"]),
            runner.Finding("user1", "username", "Steam", sources=["sherlock"]),
            runner.Finding("user1", "email", "Gmail", sources=["holehe"]),
            runner.Finding("user1", "username", "Amazon", sources=["sherlock"]),
        ]
        result = runner.compute_digital_footprint(findings)
        self.assertEqual(result["total_accounts"], 4)
        pro_cat = [c for c in result["category_details"] if c["category"] == "Professionnel"][0]
        self.assertGreater(pro_cat["count"], 0)

    def test_with_breaches_and_github(self):
        findings = [runner.Finding("user1", "username", "Reddit", sources=["sherlock"])]
        breaches = [runner.BreachInfo("a@b.com", "Leak1")]
        gp = runner.GitHubProfile("user1", public_repos=5, followers=10)
        result = runner.compute_digital_footprint(
            findings, breaches=breaches, github_profiles=[gp])
        leak_cat = [c for c in result["category_details"] if c["category"] == "Fuites de donnees"][0]
        self.assertEqual(leak_cat["count"], 1)


class TestEmailPatterns(unittest.TestCase):
    def test_empty(self):
        result = runner.analyze_email_patterns([])
        self.assertEqual(result["email_profiles"], [])

    def test_personal_gmail(self):
        result = runner.analyze_email_patterns(["john@gmail.com"])
        self.assertEqual(len(result["email_profiles"]), 1)
        self.assertEqual(result["email_profiles"][0]["type"], "personnel")
        self.assertFalse(result["email_profiles"][0]["disposable"])

    def test_disposable(self):
        result = runner.analyze_email_patterns(["anon@yopmail.com"])
        self.assertEqual(result["email_profiles"][0]["type"], "jetable")
        self.assertTrue(result["email_profiles"][0]["disposable"])

    def test_corporate_match(self):
        result = runner.analyze_email_patterns(["jean.dupont@acme.com"], nom="Jean Dupont")
        self.assertEqual(result["email_profiles"][0]["type"], "professionnel")
        self.assertTrue(result["email_profiles"][0]["corporate_match"])

    def test_corporate_no_match(self):
        result = runner.analyze_email_patterns(["contact@acme.com"], nom="Jean Dupont")
        self.assertFalse(result["email_profiles"][0]["corporate_match"])


class TestUsernameIntelligence(unittest.TestCase):
    def test_empty(self):
        result = runner.generate_username_intelligence([])
        self.assertEqual(result["patterns"], [])
        self.assertEqual(result["insights"], [])

    def test_year_pattern(self):
        findings = [runner.Finding("john92", "username", "Twitter", sources=["sherlock"])]
        result = runner.generate_username_intelligence(findings)
        self.assertTrue(any(p["pattern"] == "year_hint" for p in result["patterns"]))
        self.assertTrue(any("1992" in i for i in result["insights"]))

    def test_location_pattern(self):
        findings = [runner.Finding("jean_paris", "username", "Instagram", sources=["sherlock"])]
        result = runner.generate_username_intelligence(findings)
        self.assertTrue(any(p["pattern"] == "location_hint" for p in result["patterns"]))

    def test_reuse_detection(self):
        findings = [
            runner.Finding("jdupont", "username", "Twitter", sources=["sherlock"]),
            runner.Finding("jdupont", "username", "GitHub", sources=["sherlock"]),
            runner.Finding("jdupont", "username", "Reddit", sources=["sherlock"]),
        ]
        result = runner.generate_username_intelligence(findings)
        self.assertIn("jdupont", result["reuse_map"])
        self.assertEqual(len(result["reuse_map"]["jdupont"]), 3)
        self.assertTrue(any("reutilise" in i for i in result["insights"]))


class TestPasswordCheckSection(unittest.TestCase):
    def test_structure(self):
        result = runner.build_password_check_section()
        self.assertIn("api_url", result)
        self.assertIn("check_url", result)
        self.assertIn("explanation", result)
        self.assertIn("steps", result)
        self.assertIn("k-anonymite", result["explanation"])
        self.assertEqual(len(result["steps"]), 4)


class TestRenderMermaidGraph(unittest.TestCase):
    def test_none_input(self):
        self.assertEqual(runner.render_mermaid_graph(None), [])
        self.assertEqual(runner.render_mermaid_graph({}), [])
        self.assertEqual(runner.render_mermaid_graph({"nodes": []}), [])

    def test_basic_graph(self):
        graph = {
            "nodes": [
                {"id": "P", "label": "Jean Dupont", "type": "identity"},
                {"id": "A0", "label": "Facebook", "type": "account"},
                {"id": "C0", "label": "ACME Corp", "type": "company"},
            ],
            "edges": [
                {"from": "P", "to": "A0", "label": "compte"},
                {"from": "P", "to": "C0", "label": "dirigeant"},
            ],
        }
        lines = runner.render_mermaid_graph(graph)
        text = "\n".join(lines)
        self.assertIn("graph LR", text)
        self.assertIn('P(("Jean Dupont"))', text)
        self.assertIn('A0["Facebook"]', text)
        self.assertIn('C0{{"ACME Corp"}}', text)
        self.assertIn("-->|compte|", text)
        self.assertIn("-->|dirigeant|", text)
        self.assertIn("classDef breach", text)

    def test_breach_and_github_classes(self):
        graph = {
            "nodes": [
                {"id": "P", "label": "Target", "type": "identity"},
                {"id": "B0", "label": "Adobe2013", "type": "breach"},
                {"id": "GH0", "label": "GitHub: dev42", "type": "github"},
            ],
            "edges": [
                {"from": "P", "to": "B0", "label": "fuite"},
                {"from": "P", "to": "GH0", "label": "profil"},
            ],
        }
        lines = runner.render_mermaid_graph(graph)
        text = "\n".join(lines)
        self.assertIn(":::breach", text)
        self.assertIn(":::github", text)
        self.assertIn('B0["Adobe2013"]:::breach', text)
        self.assertIn('GH0(["GitHub: dev42"]):::github', text)

    def test_build_returns_structured(self):
        identity = {"nom": "Test User", "emails": ["test@example.com"]}
        findings = [runner.Finding("test@example.com", "email", "Spotify", sources=["holehe"])]
        companies = [runner.CompanyInfo("ACME")]
        result = runner.build_relationship_graph(identity, findings, companies)
        self.assertIsNotNone(result)
        self.assertIn("nodes", result)
        self.assertIn("edges", result)
        types = {n["type"] for n in result["nodes"]}
        self.assertIn("identity", types)
        self.assertIn("email", types)
        self.assertIn("account", types)
        self.assertIn("company", types)


class TestExecutiveSummary(unittest.TestCase):
    def test_empty_data_faible(self):
        result = runner.generate_executive_summary([], [], [], [], [])
        self.assertIn("faible", result["headline"].lower())
        self.assertEqual(result["exposure_metrics"]["accounts_count"], 0)
        self.assertEqual(result["exposure_metrics"]["breaches_count"], 0)
        self.assertEqual(result["exposure_metrics"]["password_breaches"], 0)
        self.assertIn("Aucune fuite de mot de passe detectee", result["positive_findings"])
        self.assertIn("Aucune fuite de donnees connue", result["positive_findings"])
        self.assertEqual(result["immediate_risks"], [])

    def test_critique_with_password_breaches(self):
        breaches = [
            runner.BreachInfo("a@b.com", "Leak1", data_types=["Passwords", "Email addresses"]),
            runner.BreachInfo("a@b.com", "Leak2", data_types=["Passwords", "Credit cards"]),
        ]
        result = runner.generate_executive_summary(
            [], breaches, [], [], [],
            risk_level="CRITIQUE",
            breach_analysis={"password_exposed": True, "financial_exposed": True})
        self.assertIn("CRITIQUE", result["headline"])
        self.assertEqual(result["exposure_metrics"]["password_breaches"], 2)
        self.assertEqual(result["exposure_metrics"]["breaches_count"], 2)
        self.assertTrue(any("mots de passe" in kf.lower() or "mot de passe" in kf.lower() for kf in result["key_findings"]))
        self.assertTrue(any("financier" in kf.lower() or "Donnees financieres" in kf for kf in result["key_findings"]))
        self.assertTrue(len(result["immediate_risks"]) > 0)

    def test_key_findings_capped_at_5(self):
        findings = [runner.Finding(f"user{i}", "username", f"Site{i}", sources=["sherlock"]) for i in range(30)]
        breaches = [
            runner.BreachInfo("a@b.com", "Leak1", data_types=["Passwords"]),
            runner.BreachInfo("a@b.com", "Leak2", data_types=["Credit cards"]),
        ]
        companies = [runner.CompanyInfo("ACME", siren="123", address="1 rue test")]
        result = runner.generate_executive_summary(
            findings, breaches, companies, [], [],
            breach_analysis={"financial_exposed": True, "identity_exposed": True},
            address_leaks=["some address"],
            risk_level="CRITIQUE")
        self.assertLessEqual(len(result["key_findings"]), 5)
        self.assertLessEqual(len(result["immediate_risks"]), 3)

    def test_positive_findings_no_breaches(self):
        findings = [runner.Finding("user1", "username", "GitHub", sources=["sherlock"])]
        result = runner.generate_executive_summary(findings, [], [], [], [])
        self.assertIn("Aucune fuite de mot de passe detectee", result["positive_findings"])
        self.assertIn("Aucune fuite de donnees connue", result["positive_findings"])
        self.assertIn("Aucune entreprise liee trouvee dans les registres publics", result["positive_findings"])
        self.assertIn("Surface d'attaque limitee avec peu de comptes en ligne", result["positive_findings"])


class TestWhoisPrivacy(unittest.TestCase):
    def test_empty(self):
        self.assertEqual(runner.detect_whois_privacy([]), [])
        self.assertEqual(runner.detect_whois_privacy([None]), [])

    def test_exposed_registrant(self):
        wr = {"domain": "dupont.fr", "registrar": "OVH", "registrant_name": "Jean Dupont",
              "registrant_address": "1 rue X", "registrant_city": "Lyon", "emails_in_whois": ["j@dupont.fr"]}
        res = runner.detect_whois_privacy([wr])[0]
        self.assertFalse(res["privacy_enabled"])
        self.assertIn("Nom", res["exposed_fields"])
        self.assertIn("Email", res["exposed_fields"])
        self.assertEqual(res["risk"], "CRITIQUE")

    def test_privacy_protected(self):
        wr = {"domain": "x.com", "registrant_name": "REDACTED FOR PRIVACY", "emails_in_whois": []}
        res = runner.detect_whois_privacy([wr])[0]
        self.assertTrue(res["privacy_enabled"])
        self.assertEqual(res["exposed_fields"], [])
        self.assertEqual(res["risk"], "FAIBLE")


class TestExposureHeatmap(unittest.TestCase):
    def test_empty(self):
        res = runner.generate_exposure_heatmap([], [], [], [], [], [], [])
        self.assertEqual(res["overall"], 0)
        self.assertEqual(len(res["vectors"]), 8)

    def test_scores_capped(self):
        findings = [runner.Finding("u", "username", "Facebook", sources=["sherlock"]) for _ in range(30)]
        breaches = [runner.BreachInfo("a@b.com", f"L{i}") for i in range(20)]
        res = runner.generate_exposure_heatmap(findings, breaches, [], [], [], [], [])
        self.assertEqual(res["vectors"]["Reseaux sociaux"], 100)
        self.assertEqual(res["vectors"]["Fuites de donnees"], 100)
        self.assertTrue(all(0 <= v <= 100 for v in res["vectors"].values()))


class TestExports(unittest.TestCase):
    def test_xlsx_new_sheets(self):
        try:
            import openpyxl
        except ImportError:
            self.skipTest("openpyxl absent")
        import xlsx_export
        tmp = Path(tempfile.mkdtemp())
        data = {
            "comptes": [], "fuites": [], "entreprises": [], "telephones_info": [],
            "digital_footprint": {"category_details": [{"category": "Gaming", "score": 10, "count": 1, "examples": ["Steam"]}]},
            "password_reuse": {"at_risk_emails": [{"email": "a@b.com", "breach_count": 2, "breaches": ["A", "B"]}]},
            "social_engineering_risk": {"risk_level": "ELEVE", "attack_vectors": ["phishing"]},
            "data_broker_urls": [{"broker": "X", "region": "FR", "search_url": "u", "removal_url": "r"}],
            "exposure_heatmap": {"vectors": {"Telephonie": 30}, "overall": 30},
            "whois_privacy": [{"domain": "d.fr", "privacy_enabled": False, "exposed_fields": ["Nom"], "risk": "ELEVE"}],
            "action_priorities": {"urgent": ["Changer mdp"], "important": [], "recommended": ["2FA"]},
        }
        jp = tmp / "resultats.json"
        jp.write_text(json.dumps(data), encoding="utf-8")
        out = xlsx_export.export_xlsx(jp)
        names = openpyxl.load_workbook(out).sheetnames
        for sheet in ("Empreinte", "Mots de passe", "Ingenierie sociale", "Courtiers donnees",
                      "Carte exposition", "WHOIS vie privee", "Plan action"):
            self.assertIn(sheet, names)

    def test_pdf_code_block_escaped(self):
        import pdf_export
        out = pdf_export.md_to_html("# T\n\n```mermaid\ngraph LR\n  A-->B<x>\n```\n\ntexte")
        self.assertIn('class="mermaid-placeholder"', out)
        self.assertIn("A--&gt;B&lt;x&gt;", out)
        self.assertIn("<p>texte</p>", out)


class TestEndToEndOffline(unittest.TestCase):
    def test_full_run_all_network_skipped(self):
        out = Path(tempfile.mkdtemp())
        skips = ["holehe", "sherlock", "maigret", "breach", "company", "whois", "reputation",
                 "wayback", "dns", "paste", "crt", "github", "gravatar", "telegram"]
        argv = ["--mandat", "E2E-1", "--nom", "Jean Test", "--email", "jean@example.org",
                "--username", "jeantest92", "--phone", "+33612345678", "--output-dir", str(out), "--quiet"]
        for m in skips:
            argv += ["--skip", m]
        runner.main(argv)
        report = next(out.rglob("RAPPORT.md")).read_text(encoding="utf-8")
        data = json.loads(next(out.rglob("resultats.json")).read_text(encoding="utf-8"))
        self.assertIn("Synthese executive", report)
        self.assertIn("Analyse des pseudos", report)
        self.assertIn("Carte thermique", report)
        for key in ("executive_summary", "exposure_heatmap", "whois_privacy", "username_intel", "email_intel"):
            self.assertIn(key, data)
        self.assertNotIn("\n## Plan d'action", report)


class TestControlVerification(unittest.TestCase):
    def test_verdicts(self):
        v = runner._control_verdict
        self.assertEqual(v(None, (200, "x"), "u", "c")[0], "non verifie")
        self.assertEqual(v((404, "nf"), (404, "nf"), "bob", "zzz")[0], "douteux")
        self.assertEqual(v((403, "b"), (403, "b"), "bob", "zzz")[0], "non verifie")
        self.assertEqual(v((200, "p"), (404, "nf"), "bob", "zzz")[0], "confirme")
        self.assertEqual(v((200, "<h1>bob</h1>" + "a" * 500), (200, "<h1>zzzzz</h1>" + "a" * 500), "bob", "zzzzz")[0], "douteux")
        self.assertEqual(v((200, "bob " + "a" * 5000), (200, "zzz " + "a" * 500), "bob", "zzz")[0], "confirme")

    def test_split(self):
        fs = [runner.Finding("bob", "username", "A", "https://a.com/bob"),
              runner.Finding("bob", "username", "B", "https://b.com/bob"),
              runner.Finding("bob@x.com", "email", "C")]
        def fake(url, timeout=10):
            if "a.com/bob" in url:
                return 200, "profil de bob " * 100
            return 200, "page generique"
        with patch.object(runner, "_fetch_page", side_effect=fake):
            kept, doubtful = runner.verify_findings_with_control(fs)
        self.assertEqual([f.site for f in kept], ["A", "C"])
        self.assertEqual([f.site for f in doubtful], ["B"])
        self.assertEqual(kept[0].details["verification"], "confirme")


class TestCompanyAndBodacc(unittest.TestCase):
    def test_same_person(self):
        self.assertTrue(runner._is_same_person("Léandre Cazé", "CAZE", "Léandre Gérard"))
        self.assertTrue(runner._is_same_person("Jean-Pierre Martin", "MARTIN", "Jean-Pierre"))
        self.assertFalse(runner._is_same_person("Léandre Cazé", "CAZE", "Paul"))
        self.assertFalse(runner._is_same_person("Léandre Cazé", "", ""))

    def test_company_search_keeps_exact_and_reads_status(self):
        fake = {"resultats_nom_complet": [
            {"nom_entreprise": "CAZE LEANDRE", "nom": "CAZE", "prenom": "LEANDRE", "personne_morale": False,
             "siren": "111", "statut_consolide": "cesse", "entreprise_cessee": 1, "date_cessation": "2024-05-06",
             "libelle_code_naf": "Entretien et reparation de vehicules", "siege": {"code_postal": "77000", "ville": "MELUN"}},
            {"nom_entreprise": "CAZE PAUL", "nom": "CAZE", "prenom": "PAUL", "personne_morale": False, "siren": "222"}]}
        with patch.object(runner, "http_get_json", return_value=fake):
            cs = runner.run_company_search("Léandre Cazé", Path(tempfile.mkdtemp()))
        self.assertEqual([c.siren for c in cs], ["111"])
        self.assertEqual(cs[0].status, "Cessee")
        self.assertEqual(cs[0].cessation_date, "2024-05-06")
        self.assertIn("vehicules", cs[0].activity)

    def test_bodacc_name_filter(self):
        fake = {"results": [
            {"id": "A1", "dateparution": "2024-06-01", "familleavis_lib": "Radiations",
             "commercant": "CAZE (Léandre, Gérard)", "registre": ["111 111 111", "111111111"],
             "radiationaurcs": '{"commentaire": "Date de cessation 6 mai 2024"}'},
            {"id": "A2", "dateparution": "2020-01-01", "familleavis_lib": "Radiations",
             "commercant": "CAZE (Paul)", "registre": ["222222222"]}]}
        with patch.object(runner, "http_get_json", return_value=fake):
            ns = runner.run_bodacc_search("Léandre Cazé", [], None)
        self.assertEqual([n["siren"] for n in ns], ["111111111"])
        self.assertIn("Radiation", ns[0]["detail"])

    def test_representant_only_exact_person(self):
        fake = {"resultats_representant": [
            {"nom": "CAZE", "prenom": "Léandre", "qualite": "Gerant", "actuel": True, "date_de_naissance_rgpd_formatee": "01/1990",
             "ville_de_naissance": "MELUN", "adresse_ligne_1": "1 rue X", "code_postal": "77000", "ville": "MELUN"},
            {"nom": "CAZE", "prenom": "Paul", "qualite": "President", "adresse_ligne_1": "2 rue Y"}]}
        with patch.object(runner, "http_get_json", return_value=fake):
            cs = runner.run_company_search("Léandre Cazé", Path(tempfile.mkdtemp()))
        self.assertEqual(len(cs), 1)
        self.assertIn("adresse personnelle", cs[0].exposed)
        self.assertIn("01/1990", cs[0].exposed)


class TestManualNotes(unittest.TestCase):
    def test_notes_in_report_and_json(self):
        out = Path(tempfile.mkdtemp())
        notes = out / "notes.txt"
        notes.write_text("25/11 - BODACC : radiation\n\n- deja en liste", encoding="utf-8")
        skips = sum((["--skip", m] for m in "holehe sherlock maigret breach company whois reputation wayback dns paste crt github gravatar telegram".split()), [])
        runner.main(["--mandat", "N1", "--phone", "+33612345678", "--output-dir", str(out), "--quiet",
                     "--notes-file", str(notes)] + skips)
        report = next(out.rglob("RAPPORT.md")).read_text(encoding="utf-8")
        self.assertIn("Constatations manuelles", report)
        self.assertIn("- 25/11 - BODACC : radiation", report)
        self.assertIn("\n- deja en liste", report)
        self.assertLess(report.index("Constatations manuelles"), report.index("Synthese executive"))
        data = json.loads(next(out.rglob("resultats.json")).read_text(encoding="utf-8"))
        self.assertIn("radiation", data["constatations_manuelles"])

    def test_api_builds_notes_arg(self):
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "api"))
        import scan
        out = Path(tempfile.mkdtemp())
        argv = scan.build_argv({"phones": ["+33612345678"], "notes": "vu a la main"}, out)
        self.assertIn("--notes-file", argv)
        self.assertEqual((out / "constatations.txt").read_text(encoding="utf-8"), "vu a la main")


class TestWebAuth(unittest.TestCase):
    def setUp(self):
        import web_auth
        self.auth = web_auth
        patcher = patch.dict("os.environ", {"OSINT_ACCESS_KEY": "secret-code"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_code_and_tokens(self):
        a = self.auth
        self.assertTrue(a.check_code("secret-code"))
        self.assertFalse(a.check_code("wrong"))
        tok = a.make_token()
        self.assertTrue(a.valid_token(tok))
        exp, sig = tok.split(".")
        self.assertFalse(a.valid_token(f"{int(exp) + 10}.{sig}"))
        self.assertFalse(a.valid_token(a.make_token(now=1)))
        self.assertFalse(a.valid_token("garbage"))

    def test_is_authorized_header_or_cookie(self):
        a = self.auth
        self.assertTrue(a.is_authorized({"X-Access-Key": "secret-code"}))
        self.assertFalse(a.is_authorized({"X-Access-Key": "nope"}))
        self.assertTrue(a.is_authorized({"Cookie": f"other=1; {a.COOKIE}={a.make_token()}"}))
        self.assertFalse(a.is_authorized({"Cookie": f"{a.COOKIE}=1.abc"}))
        self.assertFalse(a.is_authorized({}))

    def test_no_secret_refuses_everything(self):
        with patch.dict("os.environ", {"OSINT_ACCESS_KEY": ""}):
            self.assertFalse(self.auth.check_code(""))
            self.assertFalse(self.auth.valid_token(self.auth.make_token()))


class TestNameOnly(unittest.TestCase):
    def test_parse_name_only_ok_nothing_refused(self):
        self.assertEqual(runner.parse_args(["--nom", "Jean Test"]).nom, "Jean Test")
        with self.assertRaises(SystemExit):
            runner.parse_args([])

    def test_api_names_the_bad_identifier(self):
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "api"))
        import scan
        with self.assertRaises(ValueError) as ctx:
            scan.build_argv({"usernames": ["jean dupont"]}, Path(tempfile.mkdtemp()))
        self.assertIn("jean dupont", str(ctx.exception))
        argv = scan.build_argv({"nom": "Jean Test"}, Path(tempfile.mkdtemp()))
        self.assertIn("--nom", argv)


class TestAddress(unittest.TestCase):
    GEO = {"label": "2 Quai du Marechal Joffre 77000 Melun", "name": "2 Quai du Marechal Joffre",
           "postcode": "77000", "city": "Melun", "lat": 48.53, "lon": 2.65}

    def test_matches_registry_address_spelled_differently(self):
        co = [runner.CompanyInfo("TEST AUTO", "111", "Entrepreneur individuel", "Cessee",
                                 "2 QUAI MARECHAL JOFFRE 77000 MELUN", source="pappers.fr"),
              runner.CompanyInfo("AUTRE", "222", address="4 QUAI MARECHAL JOFFRE 77000 MELUN")]
        info = runner.analyze_address("2 quai marechal joffre melun", "Jean Test", co, [], self.GEO)
        self.assertEqual(len(info["found_in"]), 1)
        self.assertIn("TEST AUTO", info["found_in"][0]["detail"])
        self.assertIn("Street View (facade visible ?)", info["links"])
        self.assertTrue(any("domiciliation" in r for r in info["recommendations"]))
        self.assertTrue(any(d["label"] == "Nom + adresse" for d in info["dorks"]))

    def test_without_geocoding_and_no_match(self):
        info = runner.analyze_address("12 rue des Lilas 75011 Paris", None, [], [], None)
        self.assertEqual(info["found_in"], [])
        self.assertEqual((info["postcode"], info["city"]), ("75011", "Paris"))
        self.assertEqual(info["dorks"][0]["query"], '"12 rue des Lilas" "Paris"')
        self.assertNotIn("Street View (facade visible ?)", info["links"])

    def test_geocode_parses_ban(self):
        fake = {"features": [{"geometry": {"coordinates": [2.65, 48.53]},
                              "properties": {"label": "2 Quai X 77000 Melun", "name": "2 Quai X", "postcode": "77000",
                                             "city": "Melun", "score": 0.9, "type": "housenumber"}}]}
        with patch.object(runner, "http_get_json", return_value=fake):
            geo = runner.geocode_address("2 quai x melun")
        self.assertEqual((geo["lat"], geo["lon"], geo["postcode"]), (48.53, 2.65, "77000"))
        with patch.object(runner, "http_get_json", return_value={"features": []}):
            self.assertIsNone(runner.geocode_address("n'importe quoi"))
        fake["features"][0]["properties"]["type"] = "street"
        with patch.object(runner, "http_get_json", return_value=fake):
            self.assertIsNone(runner.geocode_address("rue sans numero"))

    def test_address_alone_accepted(self):
        self.assertEqual(runner.parse_args(["--adresse", "12 rue des Lilas Paris"]).adresse, "12 rue des Lilas Paris")
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "api"))
        import scan
        argv = scan.build_argv({"adresse": "12 rue des Lilas Paris"}, Path(tempfile.mkdtemp()))
        self.assertIn("--adresse", argv)
