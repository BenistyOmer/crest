//! The animation's thread: one animation at a time, each played to its end or cancelled by the next `play` or by `cancel`, with
//! the renderer of the chosen look (`super::current`). Started on first use; idle, it holds no window and waits on its channel.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};

use windows::Win32::Foundation::RECT;

use super::motion::Kind;
use super::{d3d, scale, Look};

/// One animation: the window to copy (its handle as a number, so it can cross threads), from where to where, which way.
pub(crate) struct Play {
    pub source: isize,
    pub from: RECT,
    pub to: RECT,
    pub kind: Kind,
    /// Run once the copy's first frame is on screen: a minimize sends its command then, so the window goes under its copy.
    pub start: Option<Box<dyn FnOnce() + Send>>,
}

/// Called once with true when the animation reached its end, false when it was cancelled or could not start.
pub(crate) type Done = Box<dyn FnOnce(bool) + Send>;

/// Every play and cancel moves it on; an animation runs while it still holds the value it started with.
static GEN: AtomicU64 = AtomicU64::new(0);
static QUEUE: OnceLock<Mutex<Sender<(Play, Done, u64)>>> = OnceLock::new();

fn queue() -> &'static Mutex<Sender<(Play, Done, u64)>> {
    QUEUE.get_or_init(|| {
        let (tx, rx) = channel::<(Play, Done, u64)>();
        let _ = std::thread::Builder::new().name("genie".into()).spawn(move || {
            if super::current() == Some(Look::Genie) {
                d3d::warm();
            }
            for (play, done, gen) in rx {
                let live = || GEN.load(Ordering::SeqCst) == gen;
                run_one(play, done, live(), |play| match super::current() {
                    // Genie from a captured frame, else Scale (a window already minimized cannot be captured).
                    Some(Look::Genie) => d3d::animate(play, || !live()).unwrap_or_else(|play| scale::animate(play, || !live())),
                    _ => scale::animate(play, || !live()),
                });
            }
        });
        Mutex::new(tx)
    })
}

/// One queued play: animated while still `live`; otherwise skipped, but its `start` still runs (a minimize from the bar waits on
/// it), then `done(false)`.
fn run_one(mut play: Play, done: Done, live: bool, animate: impl FnOnce(Play) -> bool) {
    if !live {
        if let Some(start) = play.start.take() {
            start();
        }
        return done(false);
    }
    done(animate(play));
}

/// Plays `p`, cancelling the one playing; `done` runs on the animation's thread.
pub(crate) fn play(p: Play, done: Done) {
    let gen = GEN.fetch_add(1, Ordering::SeqCst) + 1;
    if let Err(e) = queue().lock().unwrap_or_else(|e| e.into_inner()).send((p, done, gen)) {
        let (play, done, _) = e.0;
        if let Some(start) = play.start {
            start();
        }
        done(false);
    }
}

/// Starts the animation's thread, which readies Genie's device when Genie is chosen (`d3d::warm`).
pub(crate) fn warm() {
    let _ = queue();
}

/// Ends the animation playing, if any, before its end.
pub(crate) fn cancel() {
    GEN.fetch_add(1, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowRect};

    /// Live: a copy of the window titled GENIE_TITLE (exact) shrinks to the bottom left and back; the real window is not touched.
    #[test]
    #[ignore]
    fn a_copy_of_a_window_shrinks_to_the_bottom_left_and_back() {
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        let title: Vec<u16> = std::env::var("GENIE_TITLE").unwrap().encode_utf16().chain([0]).collect();
        let hwnd: HWND = unsafe { FindWindowW(None, windows::core::PCWSTR(title.as_ptr())) }.unwrap();
        let mut from = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut from) }.unwrap();
        let button = RECT { left: 200, top: from.bottom - 120, right: 280, bottom: from.bottom - 40 };
        for (kind, a, b) in [(Kind::Minimize, from, button), (Kind::Restore, button, from)] {
            let (tx, rx) = channel();
            let start = std::time::Instant::now();
            play(Play { source: hwnd.0 as isize, from: a, to: b, kind, start: None }, Box::new(move |done| tx.send(done).unwrap()));
            assert!(rx.recv().unwrap(), "{kind:?} did not finish");
            println!("{kind:?} took {:?}", start.elapsed());
        }
    }

    #[test]
    fn a_play_no_longer_live_still_runs_its_start() {
        use std::sync::atomic::{AtomicBool, Ordering};
        use std::sync::Arc;
        let (started, finished) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(true)));
        let (s, f) = (started.clone(), finished.clone());
        let play = Play { source: 0, from: RECT::default(), to: RECT::default(), kind: Kind::Minimize, start: Some(Box::new(move || s.store(true, Ordering::SeqCst))) };
        run_one(play, Box::new(move |done| f.store(done, Ordering::SeqCst)), false, |_| panic!("not animated"));
        assert!(started.load(Ordering::SeqCst), "the bar's minimize must still be sent");
        assert!(!finished.load(Ordering::SeqCst));
    }
}
