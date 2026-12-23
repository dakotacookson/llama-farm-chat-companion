package com.dakotacookson.llamafarmchat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanionUtilTest {
    @Test fun addsHttpsScheme() {
        assertEquals("https://100.64.0.5:8199", CompanionUtil.normalizeUrl("100.64.0.5:8199"))
        assertEquals("https://localhost:8199", CompanionUtil.normalizeUrl("localhost:8199"))
        assertEquals("https://127.0.0.1:8199", CompanionUtil.normalizeUrl("127.0.0.1:8199"))
        assertEquals("http://localhost:8199", CompanionUtil.normalizeUrl("http://localhost:8199"))
    }

    @Test fun keepsHttpsAndStripsTrailingSlashes() {
        assertEquals("https://farm.example.com",
            CompanionUtil.normalizeUrl("https://farm.example.com/"))
        assertEquals("https://farm.example.com/base",
            CompanionUtil.normalizeUrl("https://farm.example.com/base///"))
    }

    @Test fun rejectsNonLoopbackCleartext() {
        assertEquals("", CompanionUtil.normalizeUrl("http://100.64.0.5:8199"))
        assertEquals("", CompanionUtil.normalizeUrl("http://farm.example.com"))
    }

    @Test fun rejectsNonHttpSchemes() {
        assertEquals("", CompanionUtil.normalizeUrl("ftp://farm"))
        assertEquals("", CompanionUtil.normalizeUrl("javascript:alert(1)"))
        assertEquals("", CompanionUtil.normalizeUrl("file:///etc/passwd"))
        assertEquals("", CompanionUtil.normalizeUrl("mailto:a@b.c"))
    }

    @Test fun rejectsCredentialsAndEmpty() {
        assertEquals("", CompanionUtil.normalizeUrl("http://user:pass@host:8199"))
        assertEquals("", CompanionUtil.normalizeUrl(""))
    }

    @Test fun normalizePinStripsPrefixAndNonHex() {
        assertEquals("aabbcc", CompanionUtil.normalizePin("SHA256/AA:bb-cc"))
        assertEquals("", CompanionUtil.normalizePin(""))
    }

    @Test fun matchesPinComparesNormalizedValues() {
        assertTrue(CompanionUtil.matchesPin("SHA256/aa:bb", "aa bb"))
        assertFalse(CompanionUtil.matchesPin("", ""))
        assertFalse(CompanionUtil.matchesPin("aa", "bb"))
    }

    @Test fun sha256OfEmptyInputMatchesKnownDigest() {
        assertEquals(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            CompanionUtil.sha256(ByteArray(0))
        )
    }

    @Test fun companionUrlStartsOnHarness() {
        assertEquals("https://farm.example.com/?companion=1&sso=browser",
            CompanionUtil.companionUrl("https://farm.example.com"))
        assertEquals("https://farm.example.com/base/?companion=1&sso=browser",
            CompanionUtil.companionUrl("https://farm.example.com/base/"))
        assertEquals("http://localhost:8199/?companion=1&sso=browser",
            CompanionUtil.companionUrl("http://localhost:8199"))
    }

    @Test fun originOfNormalizesHostAndPort() {
        assertEquals("https://farm.lan:8199", CompanionUtil.originOf("https://Farm.LAN:8199/x/"))
        assertEquals("", CompanionUtil.originOf("javascript:alert(1)"))
    }

    @Test fun pairExchangeCannotMoveToAnotherOrigin() {
        val base = "https://farm.lan:8199"
        assertEquals("https://farm.lan:8199/x", CompanionUtil.sameOriginUrl(base, "https://farm.lan:8199/x"))
        assertEquals(base, CompanionUtil.sameOriginUrl(base, "https://evil.example:8199"))
        assertEquals(base, CompanionUtil.sameOriginUrl(base, ""))
    }

    @Test fun ssoStartOpensInTheBrowserWithTheHandOffPage() {
        val base = "https://farm.lan:8199"
        assertEquals("https://farm.lan:8199/api/auth/sso/google/start?next=%2Fcompanion%2Fsso-done",
            CompanionUtil.ssoBrowserUrl(base, "https://farm.lan:8199/api/auth/sso/google/start?next=%2F"))
        assertEquals("", CompanionUtil.ssoBrowserUrl(base, "https://farm.lan:8199/api/auth/sso/google/callback"))
        assertEquals("", CompanionUtil.ssoBrowserUrl(base, "https://evil.example/api/auth/sso/google/start"))
        assertEquals("", CompanionUtil.ssoBrowserUrl(base, "https://farm.lan:8199/api/auth/sso/../x/start"))
        assertEquals("", CompanionUtil.ssoBrowserUrl("", "https://farm.lan:8199/api/auth/sso/google/start"))
    }
}
