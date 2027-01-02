package app.openhybrid.android;

import org.junit.Test;

public class WorkoutReturnGateTest {
    private final WorkoutReturnGate gate = new WorkoutReturnGate();
    private final StringBuilder events = new StringBuilder();

    private void drain(long ticket) {
        gate.drain(ticket, () -> events.append('F'), () -> events.append('W'));
    }

    private void expect(String expected, boolean pending) {
        if (!expected.contentEquals(events) || gate.hasPending() != pending) {
            throw new AssertionError("Events=" + events + ", pending=" + gate.hasPending());
        }
    }

    @Test public void coldStartWaitsForDocument() {
        gate.request();
        long ticket = gate.resume();
        drain(ticket);
        expect("", true);
        gate.pageFinished();
        drain(ticket);
        drain(ticket);
        expect("FW", false);
    }

    @Test public void pausedBeforePostedCallback() {
        gate.pageFinished();
        long old = gate.resume();
        gate.request();
        gate.pause();
        drain(old);
        expect("", true);
        long current = gate.resume();
        drain(old);
        expect("", true);
        drain(current);
        expect("FW", false);
    }

    @Test public void reloadWithPendingTap() {
        gate.pageFinished();
        long ticket = gate.resume();
        drain(ticket);
        gate.request();
        gate.pageStarted();
        drain(ticket);
        expect("F", true);
        gate.pageFinished();
        drain(ticket);
        expect("FFW", false);
    }

    @Test public void warmTapAndDuplicates() {
        long ticket = gate.resume();
        gate.pageFinished();
        drain(ticket);
        expect("F", false);
        gate.request();
        gate.request();
        drain(ticket);
        drain(ticket);
        expect("FW", false);
        gate.request();
        drain(ticket);
        expect("FWW", false);
    }

    @Test public void pageReadyWhilePaused() {
        gate.request();
        gate.pageFinished();
        drain(gate.generation());
        expect("", true);
        drain(gate.resume());
        expect("FW", false);
    }

    @Test public void pauseDuringForeground() {
        gate.pageFinished();
        gate.request();
        gate.drain(gate.resume(), gate::pause, () -> events.append('W'));
        expect("", true);
        drain(gate.resume());
        expect("FW", false);
    }

    @Test public void reloadDuringForegroundKeepsPending() {
        gate.pageFinished();
        gate.request();
        gate.drain(gate.resume(), gate::pageStarted, () -> events.append('W'));
        expect("", true);
        gate.pageFinished();
        drain(gate.generation());
        expect("FW", false);
    }

    @Test public void coldStartPauseBeforeDocumentPreservesPendingTap() {
        gate.request();
        long first = gate.resume();
        gate.pause();
        drain(first);
        expect("", true);
        gate.pageStarted();
        long second = gate.resume();
        drain(first);
        expect("", true);
        drain(second);
        expect("", true);
        gate.pageFinished();
        drain(first);
        drain(second);
        expect("FW", false);
    }

    @Test public void repeatedTapsDuringReloadCoalesceIntoOneNavigation() {
        gate.pageFinished();
        long ticket = gate.resume();
        drain(ticket);
        expect("F", false);
        gate.request();
        gate.request();
        gate.request();
        gate.pageStarted();
        drain(ticket);
        expect("F", true);
        gate.pageFinished();
        drain(ticket);
        drain(ticket);
        expect("FFW", false);
    }

    @Test public void staleTicketAfterResumeAndPageFinishCannotDrain() {
        gate.pageFinished();
        gate.request();
        long old = gate.resume();
        gate.pause();
        long current = gate.resume();
        gate.pageStarted();
        gate.pageFinished();
        drain(old);
        expect("", true);
        drain(current);
        expect("FW", false);
    }
}
