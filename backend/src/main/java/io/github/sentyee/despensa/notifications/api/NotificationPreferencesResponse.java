package io.github.sentyee.despensa.notifications.api;

public record NotificationPreferencesResponse(
    int daysBeforeDefault, boolean dailySummary, String summaryTime) {}
