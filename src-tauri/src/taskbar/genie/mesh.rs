//! The Genie's shape, pure: the window as `rows` horizontal strips, top to bottom, at progress `p` of going into its button. The
//! edge nearest the button narrows first, toward the button's width along a smooth curve, and reaches the button's edge; then the
//! rest slides after it into the button. A button above the window (a bar at the top) is the same shape upside down.

use windows::Win32::Foundation::RECT;

fn smooth(x: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}

/// Upside down: y becomes -y, so a button above is below.
fn flip(r: RECT) -> RECT {
    RECT { left: r.left, top: -r.bottom, right: r.right, bottom: -r.top }
}

/// The strips' rects, the window's top strip first, at progress `p` (0: the window, 1: inside the button).
pub fn genie_rows(window: RECT, button: RECT, p: f64, rows: usize) -> Vec<RECT> {
    let up = button.top + button.bottom < window.top + window.bottom;
    if up {
        let mut flipped: Vec<RECT> = down_rows(flip(window), flip(button), p, rows).into_iter().map(flip).collect();
        flipped.reverse();
        return flipped;
    }
    down_rows(window, button, p, rows)
}

/// `genie_rows` with the button below the window.
fn down_rows(w: RECT, b: RECT, p: f64, rows: usize) -> Vec<RECT> {
    let f = |v: i32| v as f64;
    // The near edge goes first (`reach`), the far edge follows a little later (`slide`).
    let (reach, slide) = (smooth(p / 0.45), smooth((p - 0.3) / 0.7));
    let top = lerp(f(w.top), f(b.top), slide);
    let bottom = lerp(f(w.bottom), f(b.bottom), reach);
    let span = (f(b.top) - f(w.top)).max(1.0);
    let edge = |y: f64| {
        let s = smooth((y - f(w.top)) / span);
        (lerp(f(w.left), lerp(f(w.left), f(b.left), s), reach), lerp(f(w.right), lerp(f(w.right), f(b.right), s), reach))
    };
    let at = |k: usize| lerp(top, bottom, k as f64 / rows as f64);
    (0..rows)
        .map(|k| {
            let (y0, y1) = (at(k), at(k + 1));
            let (left, right) = edge((y0 + y1) / 2.0);
            RECT { left: left.round() as i32, top: y0.round() as i32, right: right.round() as i32, bottom: y1.round() as i32 }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    const WINDOW: RECT = RECT { left: 200, top: 100, right: 2200, bottom: 1500 };
    const BELOW: RECT = RECT { left: 1000, top: 1720, right: 1080, bottom: 1790 };
    const ABOVE: RECT = RECT { left: 1000, top: 10, right: 1080, bottom: 80 };

    fn width(r: &RECT) -> i32 {
        r.right - r.left
    }

    #[test]
    fn the_strips_start_as_the_window() {
        let rows = genie_rows(WINDOW, BELOW, 0.0, 40);
        assert_eq!(rows.len(), 40);
        assert_eq!((rows[0].top, rows[39].bottom), (WINDOW.top, WINDOW.bottom));
        assert!(rows.iter().all(|row| row.left == WINDOW.left && row.right == WINDOW.right));
        assert!(rows.windows(2).all(|w| w[0].bottom == w[1].top));
    }

    #[test]
    fn the_strips_end_inside_the_button() {
        for button in [BELOW, ABOVE] {
            for row in genie_rows(WINDOW, button, 1.0, 40) {
                assert!(row.left >= button.left && row.right <= button.right && row.top >= button.top && row.bottom <= button.bottom, "{row:?} {button:?}");
            }
        }
    }

    #[test]
    fn the_edge_near_the_button_narrows_first() {
        let rows = genie_rows(WINDOW, BELOW, 0.5, 40);
        assert!(width(&rows[39]) < width(&rows[0]));
        let rows = genie_rows(WINDOW, ABOVE, 0.5, 40);
        assert!(width(&rows[0]) < width(&rows[39]));
    }

    #[test]
    fn every_strip_stays_ordered() {
        for button in [BELOW, ABOVE, r(100, 1700, 180, 1790)] {
            for i in 0..=20 {
                let rows = genie_rows(WINDOW, button, i as f64 / 20.0, 40);
                assert!(rows.iter().all(|row| row.left <= row.right && row.top <= row.bottom), "{i}");
            }
        }
    }
}
