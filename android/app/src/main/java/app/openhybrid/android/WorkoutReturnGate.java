package app.openhybrid.android;

/** UI-thread only. Taps express a destination, so pending duplicates coalesce. */
final class WorkoutReturnGate {
    private boolean pending;
    private boolean resumed;
    private boolean pageReady;
    private boolean foregroundSent;
    private long generation;

    void request() { pending = true; }
    boolean hasPending() { return pending; }

    long resume() {
        resumed = true;
        foregroundSent = false;
        return ++generation;
    }

    void pause() { resumed = false; }

    void pageStarted() {
        pageReady = false;
        foregroundSent = false;
    }

    void pageFinished() { pageReady = true; }

    long generation() { return generation; }

    // Run inside the WebView queue, never when scheduling the callback.
    void drain(long ticket, Runnable foreground, Runnable openWorkout) {
        if (!resumed || !pageReady || ticket != generation) return;
        if (!foregroundSent) {
            foregroundSent = true;
            foreground.run();
        }
        if (!pending || !resumed || !pageReady || ticket != generation) return;
        pending = false;
        openWorkout.run();
    }
}
