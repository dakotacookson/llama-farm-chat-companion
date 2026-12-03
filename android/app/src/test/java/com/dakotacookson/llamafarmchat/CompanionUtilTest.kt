package com.dakotacookson.llamafarmchat

import org.junit.Assert.assertEquals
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
}
