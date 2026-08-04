"""Tests for the brute-force limiter.

The counting itself is exercised against the real database by the integration
run; these cover the part that is easy to get wrong and invisible when it is —
which address the limiter decides to count against.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.auth.rate_limit import client_ip
from app.config import settings


def fake_request(*, peer: str | None, forwarded: str | None = None):
    headers = {"x-forwarded-for": forwarded} if forwarded else {}
    return SimpleNamespace(
        client=SimpleNamespace(host=peer) if peer else None,
        headers=headers,
    )


class TestClientIp:
    def test_uses_the_socket_address_by_default(self, monkeypatch):
        monkeypatch.setattr(settings, "trusted_proxy_hops", 0)
        request = fake_request(peer="203.0.113.7")
        assert client_ip(request) == "203.0.113.7"

    def test_ignores_forwarded_header_when_no_proxy_is_configured(self, monkeypatch):
        """The default deployment has no proxy, so the header is attacker-
        controlled and must not be believed."""
        monkeypatch.setattr(settings, "trusted_proxy_hops", 0)
        request = fake_request(peer="203.0.113.7", forwarded="1.2.3.4")
        assert client_ip(request) == "203.0.113.7"

    def test_takes_the_entry_the_nearest_proxy_added(self, monkeypatch):
        """Behind one proxy the rightmost entry is the only trustworthy one."""
        monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
        request = fake_request(peer="10.0.0.1", forwarded="9.9.9.9, 203.0.113.7")
        assert client_ip(request) == "203.0.113.7"

    def test_a_spoofed_prefix_cannot_shift_the_identity(self, monkeypatch):
        """The attack this guards against: a client sending its own
        X-Forwarded-For to get a fresh identity for every request. Reading from
        the right means whatever it invents is ignored."""
        monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
        seen = {
            client_ip(
                fake_request(peer="10.0.0.1", forwarded=f"{spoof}, 203.0.113.7")
            )
            for spoof in ("1.1.1.1", "2.2.2.2", "3.3.3.3")
        }
        assert seen == {"203.0.113.7"}

    def test_two_proxies_skip_two_entries(self, monkeypatch):
        monkeypatch.setattr(settings, "trusted_proxy_hops", 2)
        request = fake_request(peer="10.0.0.1", forwarded="9.9.9.9, 203.0.113.7, 10.0.0.2")
        assert client_ip(request) == "203.0.113.7"

    def test_short_chain_falls_back_to_the_socket(self, monkeypatch):
        """A request arriving without going through the expected proxies must
        not read past the end of the chain."""
        monkeypatch.setattr(settings, "trusted_proxy_hops", 2)
        request = fake_request(peer="10.0.0.1", forwarded="203.0.113.7")
        assert client_ip(request) == "10.0.0.1"

    def test_missing_peer_is_labelled_rather_than_crashing(self, monkeypatch):
        monkeypatch.setattr(settings, "trusted_proxy_hops", 0)
        assert client_ip(fake_request(peer=None)) == "unknown"

    def test_result_fits_the_column(self, monkeypatch):
        """ip is String(45); an over-long header value must not blow up the
        insert."""
        monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
        request = fake_request(peer="10.0.0.1", forwarded="x" * 300)
        assert len(client_ip(request)) <= 45


@pytest.mark.parametrize(
    "name, value",
    [
        ("login_max_per_email", settings.login_max_per_email),
        ("login_max_per_ip", settings.login_max_per_ip),
        ("login_window_minutes", settings.login_window_minutes),
    ],
)
def test_limits_are_positive(name, value):
    """A zero or negative ceiling would lock every user out permanently."""
    assert value > 0, name


def test_ip_ceiling_is_above_the_email_ceiling():
    """One address is expected to carry several people behind NAT, so the
    per-IP allowance has to be the looser of the two or ordinary users on a
    shared connection start tripping it."""
    assert settings.login_max_per_ip > settings.login_max_per_email
