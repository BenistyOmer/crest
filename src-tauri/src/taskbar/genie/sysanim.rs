//! Windows' own minimize and maximize animation ("Animate windows when minimizing and maximizing", `SPI_SETANIMATION`), which
//! would play on top of Crest's: off while Crest animates windows, and always given back.
//!
//! Before turning it off Crest writes what it found to `window-animation` beside the taskbar's record (explorer.rs), "1" for on
//! and "0" for off; a second `hold` keeps that first value, the user's. `give_back` puts it back and removes the record: when the
//! option or the bar goes off and when Crest quits (explorer.rs `set_mode` Off, `restore`), from the guard after a crash and
//! from the uninstaller. At start `give_back_left` gives back only what an earlier run left, never this run's own hold.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, ANIMATIONINFO, SPIF_SENDCHANGE, SPI_GETANIMATION, SPI_SETANIMATION, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS};

/// This run turned the animation off and has not given it back yet.
static HELD: AtomicBool = AtomicBool::new(false);

/// The record's content.
fn format(on: bool) -> &'static str {
    if on { "1" } else { "0" }
}

/// What the record says the user had; None for anything else, which is left as it is.
fn parse(text: &str) -> Option<bool> {
    match text.trim() {
        "1" => Some(true),
        "0" => Some(false),
        _ => None,
    }
}

fn beside(taskbar_record: &Path) -> PathBuf {
    taskbar_record.with_file_name("window-animation")
}

pub(crate) fn record_path() -> Option<PathBuf> {
    super::super::explorer::record_path().map(|p| beside(&p))
}

fn read() -> Option<bool> {
    let mut info = ANIMATIONINFO { cbSize: size_of::<ANIMATIONINFO>() as u32, iMinAnimate: 0 };
    let size = info.cbSize;
    unsafe { SystemParametersInfoW(SPI_GETANIMATION, size, Some(&mut info as *mut _ as *mut _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) }.ok()?;
    Some(info.iMinAnimate != 0)
}

fn write(on: bool) {
    let mut info = ANIMATIONINFO { cbSize: size_of::<ANIMATIONINFO>() as u32, iMinAnimate: on as i32 };
    let size = info.cbSize;
    let _ = unsafe { SystemParametersInfoW(SPI_SETANIMATION, size, Some(&mut info as *mut _ as *mut _), SPIF_SENDCHANGE) };
}

/// Turns Windows' animation off, the value found first written down before.
pub(crate) fn hold() {
    let Some(path) = record_path() else { return };
    if !path.exists() {
        let Some(found) = read() else { return };
        if fs::write(&path, format(found)).is_err() {
            return;
        }
    }
    HELD.store(true, Ordering::SeqCst);
    write(false);
}

/// Puts back what the record says and removes it; without a record, nothing.
pub(crate) fn give_back() {
    HELD.store(false, Ordering::SeqCst);
    let Some(path) = record_path() else { return };
    let Ok(text) = fs::read_to_string(&path) else { return };
    if let Some(on) = parse(&text) {
        write(on);
    }
    let _ = fs::remove_file(path);
}

/// At start: what a run that ended without `give_back` left, never this run's own hold.
pub(crate) fn give_back_left() {
    if !HELD.load(Ordering::SeqCst) {
        give_back();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    #[test]
    fn the_record_keeps_the_value_crest_found() {
        assert_eq!(parse(format(true)), Some(true));
        assert_eq!(parse(format(false)), Some(false));
        assert_eq!(parse("garbage"), None);
        assert_eq!(parse(""), None);
    }

    /// Live: turns the user's setting off and back. Run alone, with Crest closed.
    #[test]
    #[ignore]
    fn hold_then_give_back_leaves_the_setting_as_found() {
        let before = read();
        hold();
        assert_eq!(read(), Some(false));
        give_back();
        assert_eq!(read(), before);
        assert!(!record_path().unwrap().exists());
    }

    #[test]
    fn the_record_lives_beside_the_taskbar_record() {
        assert_eq!(beside(Path::new(r"C:\Crest\data\taskbar-hidden")), PathBuf::from(r"C:\Crest\data\window-animation"));
    }
}
