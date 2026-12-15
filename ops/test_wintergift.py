"""Offline deployment checks. No Docker, network, or database access."""
import json
import os
import secrets
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

import wintergift as wg


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"APP_PORT": "8088", "MYSQL_CONTAINER": "db"}, clear=True)
        cmd = patch.object(wg, "run")
        output = patch("builtins.print")
        for ctx in (env, output):
            ctx.start()
            self.addCleanup(ctx.stop)
        self.run_cmd = cmd.start()
        self.addCleanup(cmd.stop)

    def mysql(self, *networks):
        endpoint = {"IPAddress": "127.0.0.2", "IPPrefixLen": 24}
        self.run_cmd.side_effect = [
            "/db true mysql:8 " + json.dumps(dict.fromkeys(networks, endpoint)),
            f"8.4.0\t{uuid4()}\t3306",
        ]
        return wg.inspect_mysql("db", "")

    def test_selected_subnet_limits_grants(self):
        config = self.mysql("bridge", "private")
        self.assertEqual("private", config["MYSQL_NETWORK"])
        config["DB_PASSWORD"] = wg.password()
        self.run_cmd.side_effect = None
        wg.initialize(config)
        args, kwargs = self.run_cmd.call_args
        self.assertNotIn(config["DB_PASSWORD"], str(args))
        self.assertIn("@'127.0.0.0/255.255.255.0'", kwargs["stdin"])
        self.assertIn("UPDATE (view_count) ON wintergift.gifts", kwargs["stdin"])
        self.assertIn("INSERT ON wintergift.gift_replies", kwargs["stdin"])
        self.assertNotIn("GRANT ALL", kwargs["stdin"])

    def test_never_guesses_ambiguous_network(self):
        for names in [("bridge",), ("bridge", "one", "two")]:
            with self.assertRaisesRegex(RuntimeError, "MYSQL_NETWORK"):
                self.mysql(*names)

    @patch.object(wg.socket, "socket")
    @patch.object(wg, "inspect_mysql", return_value={"DB_HOST": "db"})
    def test_initialization_refuses_database_or_account_collision(self, *_):
        for result in ["1\n0", "0\n1", "1\n1"]:
            self.run_cmd.side_effect = ["", result]
            with self.assertRaisesRegex(RuntimeError, "同名数据库"):
                wg.preflight(True)
            self.assertIn("SELECT COUNT(*)", self.run_cmd.call_args.kwargs["stdin"])

    def test_override_secret_is_read_only_from_stdin(self):
        secret = secrets.token_urlsafe(40)
        os.environ.update(MYSQL_DBA_PASSWORD_FILE="secret", MYSQL_DBA_USER="dba")
        with patch.object(wg.Path, "is_file", return_value=True), \
                patch.object(wg.Path, "stat", return_value=SimpleNamespace(st_mode=0o600)), \
                patch.object(wg.Path, "read_bytes", return_value=(secret + "\r\n").encode()):
            wg.sql("db", "SELECT 1;")
        args, kwargs = self.run_cmd.call_args
        self.assertEqual(("dba", "stdin"), args[-2:])
        self.assertNotIn(secret, str(args))
        self.assertEqual(secret + "\nSELECT 1;\n", kwargs["stdin"])

    def test_redeploy_refuses_changed_mysql(self):
        config = {"DB_HOST": "db", "MYSQL_NETWORK": "private", "MYSQL_SERVER_UUID": str(uuid4())}
        with patch.object(wg, "read_env", return_value=config), \
                patch.object(wg, "inspect_mysql", return_value={"MYSQL_SERVER_UUID": str(uuid4())}):
            with self.assertRaisesRegex(RuntimeError, "不一致"):
                wg.preflight(False)
        self.run_cmd.assert_not_called()

    @patch.object(wg, "initialize")
    @patch.object(wg, "PENDING")
    @patch.object(wg, "UPLOADS")
    def test_build_precedes_sql_and_failed_ddl_preserves_recovery_file(self, uploads, pending, init):
        uploads.is_symlink.return_value = uploads.parent.is_symlink.return_value = False
        uploads.stat.return_value = SimpleNamespace(st_uid=10001, st_mode=0o700)
        self.run_cmd.side_effect = RuntimeError("build")
        with self.assertRaisesRegex(RuntimeError, "build"):
            wg.deploy({}, True)
        init.assert_not_called()
        pending.unlink.assert_called_once()
        pending.reset_mock()
        self.run_cmd.side_effect = None
        init.side_effect = RuntimeError("DDL")
        with self.assertRaisesRegex(RuntimeError, "DDL"):
            wg.deploy({}, True)
        pending.unlink.assert_not_called()
        pending.rename.assert_not_called()

    @patch.object(wg, "initialize")
    @patch.object(wg, "UPLOADS")
    def test_redeploy_does_not_repeat_ddl_or_recreate_other_services(self, uploads, init):
        uploads.is_symlink.return_value = uploads.parent.is_symlink.return_value = False
        uploads.stat.return_value = SimpleNamespace(st_uid=10001, st_mode=0o700)
        wg.deploy({}, False)
        init.assert_not_called()
        self.assertEqual(2, self.run_cmd.call_count)
        args = self.run_cmd.call_args.args
        self.assertIn("--no-deps", args)
        self.assertEqual(wg.SERVICE, args[-1])

    def test_verify_cleans_only_its_own_gift_even_on_failure(self):
        marker = secrets.token_hex(20)
        gift = {"recipientName": "wg-" + marker, "message": "wg-" + marker,
                "viewCount": 1, "templateId": "ice-ide-tree"}
        created = json.dumps({"shortCode": "AQc45e", "sharePath": "/g/AQc45e"})
        prefix = ["a" * 64, "started", "html", created]
        config = {"APP_PORT": "8088", "APP_BIND": "127.0.0.1", "DB_HOST": "db"}
        for failure in [True, False]:
            self.run_cmd.reset_mock()
            self.run_cmd.side_effect = prefix + ([RuntimeError("GET"), "0"] if failure else
                                                  [json.dumps(gift), "1", "0", "OK"])
            with patch.object(wg.secrets, "token_hex", return_value=marker):
                if failure:
                    with self.assertRaisesRegex(RuntimeError, "GET"):
                        wg.verify(config)
                else:
                    wg.verify(config)
            cleanup = [call.kwargs["stdin"] for call in self.run_cmd.call_args_list
                       if "DELETE FROM" in call.kwargs.get("stdin", "")]
            self.assertEqual(1, len(cleanup))
            self.assertIn("recipient_name='wg-" + marker + "'", cleanup[0])
            self.assertIn("short_code='AQc45e' LIMIT 1", cleanup[0])
