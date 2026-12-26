package io.github.sentyee.despensa.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class RateLimitFilterTest {

  @Test
  void usesRemoteAddressAndIgnoresForwardedHeaderByDefault() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setRemoteAddr("10.0.0.5");
    request.addHeader("X-Forwarded-For", "203.0.113.7, 10.0.0.1");

    assertThat(RateLimitFilter.clientIp(request, false)).isEqualTo("10.0.0.5");
  }

  @Test
  void usesFirstForwardedForEntryOnlyWhenTrusted() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setRemoteAddr("10.0.0.5");
    request.addHeader("X-Forwarded-For", " 203.0.113.7 , 10.0.0.1");

    assertThat(RateLimitFilter.clientIp(request, true)).isEqualTo("203.0.113.7");
  }

  @Test
  void fallsBackToRemoteAddressWhenForwardedHeaderIsBlankOrMissing() {
    MockHttpServletRequest blank = new MockHttpServletRequest();
    blank.setRemoteAddr("10.0.0.5");
    blank.addHeader("X-Forwarded-For", " , ");
    assertThat(RateLimitFilter.clientIp(blank, true)).isEqualTo("10.0.0.5");

    MockHttpServletRequest missing = new MockHttpServletRequest();
    missing.setRemoteAddr("10.0.0.6");
    assertThat(RateLimitFilter.clientIp(missing, true)).isEqualTo("10.0.0.6");
  }
}
