package com.ma3arasool.app.notifications;

/** Alarm-only choice. Do not mutate the user's saved voice or the preview selection. */
final class AdhanSelection {
    static final String MAKKAH_FAJR = "www/assets/adhans/makkah-fajr.mp3";
    private static final String MAKKAH_DAY = "www/assets/adhans/makkah-haram.mp3";

    final String path;
    final String title;

    private AdhanSelection(String path, String title) {
        this.path = path;
        this.title = title;
    }

    static boolean isPhoneQa(String packageName) {
        return "com.ma3arasool.app".equals(packageName);
    }

    static boolean isFajrVoice(String path) {
        return MAKKAH_FAJR.equals(path) || "www/assets/adhans/abu-hazim-fajr.mp3".equals(path)
                || "www/assets/adhans/yemen-fajr.mp3".equals(path);
    }

    static AdhanSelection forAlarm(String packageName, boolean iqama, String prayer, String path, String title) {
        if (!iqama && isPhoneQa(packageName)) {
            boolean fajrVoice = isFajrVoice(path);
            if ("الفجر".equals(prayer) && !fajrVoice) {
                return new AdhanSelection(MAKKAH_FAJR, "أذان الفجر — مكة المكرمة");
            }
            if (!"الفجر".equals(prayer) && fajrVoice) {
                return new AdhanSelection(MAKKAH_DAY, "المسجد الحرام — مكة المكرمة");
            }
        }
        return new AdhanSelection(path, title);
    }

    static int endLimitMs(String packageName, String path) {
        if (!"www/assets/adhans/sheikh-zayed.mp3".equals(path)) return 0;
        // QA: the final shahada trails off near 2:56. Unrelated audio starts at 3:09.
        return isPhoneQa(packageName) ? 178000 : 141000;
    }
}

