//! Windows going into and out of their app's button on Crest's bar, as in macOS's Dock (crest-design 2026-12-01): minimized,
//! restored and opened from the bar, played on a copy of the window in an overlay while the real window is out of sight.

pub(crate) mod buttons;
pub(crate) mod motion;
pub(crate) mod overlay;
pub(crate) mod scale;
pub(crate) mod sysanim;
pub(crate) mod triggers;

use std::sync::atomic::{AtomicU8, Ordering};

/// How windows animate: the option's choice (Settings, Taskbar); off when None.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Look {
    Scale,
    Genie,
}

static LOOK: AtomicU8 = AtomicU8::new(0);

pub(crate) fn set_look(look: Option<Look>) {
    LOOK.store(
        match look {
            None => 0,
            Some(Look::Scale) => 1,
            Some(Look::Genie) => 2,
        },
        Ordering::SeqCst,
    );
}

pub(crate) fn current() -> Option<Look> {
    match LOOK.load(Ordering::SeqCst) {
        1 => Some(Look::Scale),
        2 => Some(Look::Genie),
        _ => None,
    }
}
