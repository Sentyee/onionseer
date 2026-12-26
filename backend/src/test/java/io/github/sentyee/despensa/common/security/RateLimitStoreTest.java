package io.github.sentyee.despensa.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class RateLimitStoreTest {

  private static final Duration WINDOW = Duration.ofSeconds(10);

  @Test
  void allowsUpToLimitAndThenRejectsWithRetryAfter() {
    MutableClock clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
    RateLimitStore store = new RateLimitStore(100, clock);

    assertThat(store.tryAcquire("login", 2, WINDOW, "ip:1.1.1.1").allowed()).isTrue();
    assertThat(store.tryAcquire("login", 2, WINDOW, "ip:1.1.1.1").allowed()).isTrue();

    RateLimitStore.Decision rejected = store.tryAcquire("login", 2, WINDOW, "ip:1.1.1.1");
    assertThat(rejected.allowed()).isFalse();
    assertThat(rejected.retryAfterSeconds()).isEqualTo(10);

    clock.advance(Duration.ofMillis(1500));
    RateLimitStore.Decision rejectedLater = store.tryAcquire("login", 2, WINDOW, "ip:1.1.1.1");
    assertThat(rejectedLater.allowed()).isFalse();
    assertThat(rejectedLater.retryAfterSeconds()).isEqualTo(9);
  }

  @Test
  void keysAndRulesAreIndependentAndWindowResets() {
    MutableClock clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
    RateLimitStore store = new RateLimitStore(100, clock);

    store.tryAcquire("login", 1, WINDOW, "ip:1.1.1.1");
    assertThat(store.tryAcquire("login", 1, WINDOW, "ip:1.1.1.1").allowed()).isFalse();
    assertThat(store.tryAcquire("login", 1, WINDOW, "ip:2.2.2.2").allowed()).isTrue();
    assertThat(store.tryAcquire("register", 1, WINDOW, "ip:1.1.1.1").allowed()).isTrue();

    clock.advance(WINDOW);
    assertThat(store.tryAcquire("login", 1, WINDOW, "ip:1.1.1.1").allowed()).isTrue();
  }

  @Test
  void nonPositiveLimitsOrWindowsDisableTheRule() {
    RateLimitStore store =
        new RateLimitStore(100, Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC));

    for (int i = 0; i < 5; i++) {
      assertThat(store.tryAcquire("login", 0, WINDOW, "ip:1.1.1.1").allowed()).isTrue();
      assertThat(store.tryAcquire("login", 1, Duration.ZERO, "ip:1.1.1.1").allowed()).isTrue();
      assertThat(store.tryAcquire("login", 1, Duration.ofSeconds(-1), "ip:1.1.1.1").allowed())
          .isTrue();
    }
  }

  private static final class MutableClock extends Clock {

    private Instant now;

    private MutableClock(Instant now) {
      this.now = now;
    }

    private void advance(Duration duration) {
      this.now = this.now.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
