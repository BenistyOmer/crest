//! The window animation's timing and geometry, pure: springs with the formula of `physics()` in src/design/motion.ts, the
//! window's rect moving toward its button, and the fade near the button.

use windows::Win32::Foundation::RECT;

/// Which way a window goes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Minimize,
    Restore,
    Open,
}

/// (visual duration in seconds, bounce) per kind, as the `springs` presets write them.
pub const MINIMIZE: (f64, f64) = (0.42, 0.0);
pub const RESTORE: (f64, f64) = (0.42, 0.12);
pub const OPEN: (f64, f64) = (0.42, 0.12);

pub fn preset(kind: Kind) -> (f64, f64) {
    match kind {
        Kind::Minimize => MINIMIZE,
        Kind::Restore => RESTORE,
        Kind::Open => OPEN,
    }
}

/// A spring from rest at 0 to 1, mass 1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spring {
    stiffness: f64,
    damping: f64,
}

/// motion.ts `physics(visualDuration, bounce)`: `root = 2π / (d · 1.2)`, stiffness `root²`, damping `2 (1 - b) root`.
pub fn spring(visual_duration: f64, bounce: f64) -> Spring {
    let root = 2.0 * std::f64::consts::PI / (visual_duration * 1.2);
    Spring { stiffness: root * root, damping: 2.0 * (1.0 - bounce.clamp(0.0, 0.99)) * root }
}

impl Spring {
    /// Progress at `t` seconds, closed form: critically damped without bounce, under-damped with it.
    pub fn at(&self, t: f64) -> f64 {
        1.0 - self.left(t)
    }

    /// What is still to go, 1 at the start.
    fn left(&self, t: f64) -> f64 {
        let w0 = self.stiffness.sqrt();
        let zeta = self.damping / (2.0 * w0);
        if zeta >= 1.0 - 1e-9 {
            (-w0 * t).exp() * (1.0 + w0 * t)
        } else {
            let wd = w0 * (1.0 - zeta * zeta).sqrt();
            (-zeta * w0 * t).exp() * ((wd * t).cos() + zeta * w0 / wd * (wd * t).sin())
        }
    }

    /// Close enough to rest to snap to the target unseen: within 1 % and slower than 0.5 per second. A stricter rest kept the
    /// copy on its button for a fifth of a second more, though nothing moved on screen.
    pub fn settled(&self, t: f64) -> bool {
        let speed = (self.left(t + 1e-4) - self.left(t)) / 1e-4;
        self.left(t).abs() < 1e-2 && speed.abs() < 0.5
    }
}

/// The rect `p` of the way from `from` to `to`, rounded to whole pixels; `p` may pass 1 with a bounce.
pub fn lerp_rect(from: RECT, to: RECT, p: f64) -> RECT {
    let l = |a: i32, b: i32| (a as f64 + (b - a) as f64 * p).round() as i32;
    RECT { left: l(from.left, to.left), top: l(from.top, to.top), right: l(from.right, to.right), bottom: l(from.bottom, to.bottom) }
}

/// The copy's opacity at progress `p`: a minimize fades to 0.6 over its last 30 %, a restore comes from 0.6 over its first 30 %,
/// an open is never faded (it grows from the button already whole).
pub fn opacity(kind: Kind, p: f64) -> f64 {
    let p = p.clamp(0.0, 1.0);
    match kind {
        Kind::Minimize => 1.0 - 0.4 * ((p - 0.7) / 0.3).max(0.0),
        Kind::Restore => 0.6 + 0.4 * (p / 0.3).min(1.0),
        Kind::Open => 1.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    #[test]
    fn spring_starts_at_rest_and_settles() {
        let s = spring(0.42, 0.0);
        assert_eq!(s.at(0.0), 0.0);
        assert!(!s.settled(0.1));
        assert!(!s.settled(0.42));
        assert!(s.settled(0.42 * 1.5));
        // No bounce: never past the target.
        assert!((0..200).map(|i| s.at(i as f64 / 100.0)).all(|p| p <= 1.0 + 1e-9));
        // With bounce it overshoots once and still settles.
        let b = spring(0.42, 0.12);
        assert!((0..200).map(|i| b.at(i as f64 / 100.0)).any(|p| p > 1.0));
        assert!(b.settled(0.42 * 3.0));
    }

    #[test]
    fn lerp_rect_ends_on_its_targets() {
        let (from, to) = (r(0, 0, 1000, 800), r(500, 1700, 560, 1760));
        assert_eq!(lerp_rect(from, to, 0.0), from);
        assert_eq!(lerp_rect(from, to, 1.0), to);
        assert_eq!(lerp_rect(from, to, 0.5), r(250, 850, 780, 1280));
    }

    #[test]
    fn opacity_fades_only_near_the_button() {
        assert_eq!(opacity(Kind::Minimize, 0.0), 1.0);
        assert_eq!(opacity(Kind::Minimize, 0.7), 1.0);
        assert!((opacity(Kind::Minimize, 1.0) - 0.6).abs() < 1e-9);
        assert!((opacity(Kind::Restore, 0.0) - 0.6).abs() < 1e-9);
        assert_eq!(opacity(Kind::Restore, 0.3), 1.0);
        assert_eq!(opacity(Kind::Open, 1.0), 1.0);
    }
}
