package com.wokandroll.back.assistant;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Two limits (api-contract.md section 3.21), so nobody can run up the bill of the API key: at most
 * 20 questions per IP in 10 minutes, and at most {@code ASSISTANT_DAILY_LIMIT} questions (default
 * 300) on the whole site per day (UTC). In memory, like the login counter: enough for one backend.
 */
@Component
public class AssistantRateLimiter {

  static final int MAX_MESSAGES = 20;
  static final Duration WINDOW = Duration.ofMinutes(10);
  static final int DEFAULT_DAILY_LIMIT = 300;

  /** {@link #tryAcquire} when the whole site has used up the questions of today. */
  public static final long DAY_OVER = -1;

  /** Above this many IPs, old ones are dropped, so the map cannot grow without limit. */
  private static final int CLEANUP_ABOVE = 10_000;

  private final Map<String, Deque<Instant>> sent = new ConcurrentHashMap<>();
  private final Clock clock;
  private final int dailyLimit;
  private LocalDate day;
  private int askedToday;

  @Autowired
  public AssistantRateLimiter(
      @Value("${ASSISTANT_DAILY_LIMIT:" + DEFAULT_DAILY_LIMIT + "}") int dailyLimit) {
    this(Clock.systemUTC(), dailyLimit);
  }

  AssistantRateLimiter(Clock clock) {
    this(clock, DEFAULT_DAILY_LIMIT);
  }

  AssistantRateLimiter(Clock clock, int dailyLimit) {
    this.clock = clock;
    this.dailyLimit = dailyLimit;
  }

  /**
   * Counts one question of this IP: 0 when it may go on; {@link #DAY_OVER} when the site has used
   * up the questions of today; otherwise the seconds until the oldest question of this IP in the
   * window is old enough. A question that may not go on is not counted.
   */
  public long tryAcquire(String ip) {
    Instant now = clock.instant();
    if (sent.size() > CLEANUP_ABOVE) {
      sent.values().removeIf(list -> isOld(list, now));
    }
    Deque<Instant> list = sent.computeIfAbsent(ip, key -> new ArrayDeque<>());
    synchronized (list) {
      while (!list.isEmpty() && !list.peekFirst().plus(WINDOW).isAfter(now)) {
        list.removeFirst();
      }
      if (list.size() >= MAX_MESSAGES) {
        Duration wait = Duration.between(now, list.peekFirst().plus(WINDOW));
        return Math.max(1, (wait.toMillis() + 999) / 1000);
      }
      if (!countToday(now)) {
        return DAY_OVER;
      }
      list.addLast(now);
      return 0;
    }
  }

  /** True when the site has used up the questions of today: the chat is off until midnight UTC. */
  public synchronized boolean dayOver() {
    return today(clock.instant()) >= dailyLimit;
  }

  private synchronized boolean countToday(Instant now) {
    if (today(now) >= dailyLimit) {
      return false;
    }
    askedToday++;
    return true;
  }

  /** The questions asked so far on the day of this instant; a new day starts from zero. */
  private int today(Instant now) {
    LocalDate date = LocalDate.ofInstant(now, ZoneOffset.UTC);
    if (!date.equals(day)) {
      day = date;
      askedToday = 0;
    }
    return askedToday;
  }

  private static boolean isOld(Deque<Instant> list, Instant now) {
    synchronized (list) {
      return list.isEmpty() || !list.peekLast().plus(WINDOW).isAfter(now);
    }
  }
}
