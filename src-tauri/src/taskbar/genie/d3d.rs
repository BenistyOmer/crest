//! The Genie's GPU side: one frame of the window, captured (Windows.Graphics.Capture, borderless), then drawn every frame as thin
//! strips along mesh.rs's curve with Direct2D into a DirectComposition swap chain on a popup with no surface of its own. One draw
//! list and one present per frame, paced by the screen, so the strips can be a few pixels thin and the edges look smooth.
//! Everything lives on the animation's thread (overlay.rs), the device kept between animations.

use std::cell::RefCell;
use std::mem::ManuallyDrop;
use std::time::{Duration, Instant};

use windows::core::{factory, Interface};
use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Win32::Foundation::{HMODULE, HWND, RECT};
use windows::Win32::Graphics::Dwm::{DwmFlush, DwmRegisterThumbnail, DwmUnregisterThumbnail, DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_RECTDESTINATION, DWM_TNP_VISIBLE};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::Graphics::Direct2D::Common::{D2D1_ALPHA_MODE_PREMULTIPLIED, D2D1_COLOR_F, D2D1_PIXEL_FORMAT, D2D_RECT_F};
use windows::Win32::Graphics::Direct2D::{
    D2D1CreateFactory, ID2D1Bitmap1, ID2D1DeviceContext, ID2D1Factory1, D2D1_BITMAP_OPTIONS_CANNOT_DRAW, D2D1_BITMAP_OPTIONS_NONE,
    D2D1_BITMAP_OPTIONS_TARGET, D2D1_BITMAP_PROPERTIES1, D2D1_DEVICE_CONTEXT_OPTIONS_NONE, D2D1_FACTORY_TYPE_SINGLE_THREADED, D2D1_INTERPOLATION_MODE_LINEAR,
};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Multithread, ID3D11Texture2D, D3D11_BIND_SHADER_RESOURCE, D3D11_CREATE_DEVICE_BGRA_SUPPORT,
    D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_DEFAULT,
};
use windows::Win32::Graphics::DirectComposition::{DCompositionCreateDevice, IDCompositionDevice, IDCompositionTarget, IDCompositionVisual};
use windows::Win32::Graphics::Dxgi::Common::{DXGI_ALPHA_MODE_PREMULTIPLIED, DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory2, IDXGIDevice, IDXGIFactory2, IDXGISurface, IDXGISwapChain1, DXGI_CREATE_FACTORY_FLAGS, DXGI_PRESENT, DXGI_SCALING_STRETCH,
    DXGI_SWAP_CHAIN_DESC1, DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL, DXGI_USAGE_RENDER_TARGET_OUTPUT,
};
use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::UI::WindowsAndMessaging::{
    DestroyWindow, IsIconic, ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE, WINDOW_EX_STYLE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    WS_EX_TRANSPARENT,
};

use super::mesh::genie_rows;
use super::motion::{opacity, preset, spring, Kind};
use super::overlay::Play;
use super::popup::{popup, pump, LONGEST};

/// No surface of its own (DirectComposition draws it); layered, so the pointer goes through; never activated; out of captures
/// (`popup`).
const POPUP_EX: WINDOW_EX_STYLE = WINDOW_EX_STYLE(WS_EX_LAYERED.0 | WS_EX_NOREDIRECTIONBITMAP.0 | WS_EX_TRANSPARENT.0 | WS_EX_TOPMOST.0 | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);
/// How long a window's first captured frame may take.
const CAPTURE_WAIT: Duration = Duration::from_millis(600);
/// Physical pixels per strip: thin enough that the curved edges read as smooth.
const STRIP_PX: i32 = 3;

struct Gpu {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    winrt: IDirect3DDevice,
    d2d: ID2D1DeviceContext,
    dcomp: IDCompositionDevice,
}

thread_local! {
    static GPU: RefCell<Option<Gpu>> = const { RefCell::new(None) };
}

fn make_gpu() -> windows::core::Result<Gpu> {
    unsafe {
        let (mut device, mut context) = (None, None);
        D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut device), None, Some(&mut context))?;
        let (device, context): (ID3D11Device, ID3D11DeviceContext) = (device.unwrap(), context.unwrap());
        // Windows' capture uses it from its own threads.
        let _ = device.cast::<ID3D11Multithread>()?.SetMultithreadProtected(true);
        let dxgi: IDXGIDevice = device.cast()?;
        let winrt: IDirect3DDevice = CreateDirect3D11DeviceFromDXGIDevice(&dxgi)?.cast()?;
        let factory: ID2D1Factory1 = D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)?;
        let d2d = factory.CreateDevice(&dxgi)?.CreateDeviceContext(D2D1_DEVICE_CONTEXT_OPTIONS_NONE)?;
        let dcomp: IDCompositionDevice = DCompositionCreateDevice(&dxgi)?;
        Ok(Gpu { device, context, winrt, d2d, dcomp })
    }
}

/// The thread's device, made on first use; a device that fails is made again next time.
fn with_gpu<T>(f: impl FnOnce(&Gpu) -> windows::core::Result<T>) -> Option<T> {
    GPU.with_borrow_mut(|slot| {
        if slot.is_none() {
            *slot = make_gpu().ok();
        }
        let out = f(slot.as_ref()?).ok();
        if out.is_none() {
            *slot = None;
        }
        out
    })
}

/// One frame of `hwnd` as a texture of its own, and its size; None when Windows gives none in time or only with the yellow border.
pub(crate) fn capture(hwnd: HWND) -> Option<(ID3D11Texture2D, u32, u32)> {
    if !crate::capture::glass_live::borderless() {
        return None;
    }
    with_gpu(|gpu| unsafe {
        let item: GraphicsCaptureItem = factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?.CreateForWindow(hwnd)?;
        let size = item.Size()?;
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(&gpu.winrt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 1, size)?;
        let session = pool.CreateCaptureSession(&item)?;
        let _ = session.SetIsCursorCaptureEnabled(false);
        session.SetIsBorderRequired(false)?;
        session.StartCapture()?;
        let start = Instant::now();
        let frame = loop {
            if let Ok(frame) = pool.TryGetNextFrame() {
                break frame;
            }
            if start.elapsed() > CAPTURE_WAIT {
                let _ = session.Close();
                let _ = pool.Close();
                return Err(windows::core::Error::from_hresult(windows::Win32::Foundation::E_FAIL));
            }
            std::thread::sleep(Duration::from_millis(2));
        };
        let source: ID3D11Texture2D = frame.Surface()?.cast::<IDirect3DDxgiInterfaceAccess>()?.GetInterface()?;
        let mut desc = D3D11_TEXTURE2D_DESC::default();
        source.GetDesc(&mut desc);
        desc.Usage = D3D11_USAGE_DEFAULT;
        desc.BindFlags = D3D11_BIND_SHADER_RESOURCE.0 as u32;
        desc.CPUAccessFlags = 0;
        desc.MiscFlags = 0;
        let mut copy = None;
        gpu.device.CreateTexture2D(&desc, None, Some(&mut copy))?;
        let copy = copy.unwrap();
        gpu.context.CopyResource(&copy, &source);
        let _ = frame.Close();
        let _ = session.Close();
        let _ = pool.Close();
        Ok((copy, desc.Width, desc.Height))
    })
}

/// Strips for a window `height` physical px tall: one per `STRIP_PX`, between 40 and 600. Pure.
fn strip_count(height: i32) -> usize {
    (height / STRIP_PX).clamp(40, 600) as usize
}

/// Run on the animation's thread when Genie is chosen: the device, and Windows' answer about borderless capture, ready before the
/// first animation (cold, they took about 0.3 s).
pub(crate) fn warm() {
    let _ = crate::capture::glass_live::borderless();
    let _ = with_gpu(|_| Ok(()));
}

fn bitmap_props(target: bool) -> D2D1_BITMAP_PROPERTIES1 {
    D2D1_BITMAP_PROPERTIES1 {
        pixelFormat: D2D1_PIXEL_FORMAT { format: DXGI_FORMAT_B8G8R8A8_UNORM, alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED },
        dpiX: 96.0,
        dpiY: 96.0,
        bitmapOptions: if target { D2D1_BITMAP_OPTIONS_TARGET | D2D1_BITMAP_OPTIONS_CANNOT_DRAW } else { D2D1_BITMAP_OPTIONS_NONE },
        colorContext: ManuallyDrop::new(None),
    }
}

fn union(a: RECT, b: RECT) -> RECT {
    RECT { left: a.left.min(b.left), top: a.top.min(b.top), right: a.right.max(b.right), bottom: a.bottom.max(b.bottom) }
}

/// Where a popup of the animation may stand: around both rects, inside the monitor, and never the whole monitor, which Windows
/// reads as a full-screen app and answers with Do not disturb (measured: QUNS_BUSY for the whole monitor, not 1 px short). Pure.
fn popup_bound(a: RECT, b: RECT, monitor: RECT) -> RECT {
    let u = union(a, b);
    let mut r = RECT { left: u.left.max(monitor.left), top: u.top.max(monitor.top), right: u.right.min(monitor.right), bottom: u.bottom.min(monitor.bottom) };
    if r == monitor {
        r.top += 1;
    }
    r
}

fn monitor_of(hwnd: HWND) -> RECT {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let _ = unsafe { GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &mut info) };
    info.rcMonitor
}

/// A window already minimized gives its frame only after about half a second (measured 507 ms), but its DWM picture at once: that
/// picture goes into a popup over the window's last place, which covers the gap, and the popup itself is captured. Returns the
/// frame and the cover, to take away once the Genie draws.
fn capture_down(source: HWND, at: RECT) -> Option<(ID3D11Texture2D, u32, u32, HWND)> {
    let cover_ex = WINDOW_EX_STYLE(WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0 | WS_EX_TOPMOST.0 | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);
    let hwnd = popup(at, cover_ex, true)?;
    let thumb = match unsafe { DwmRegisterThumbnail(hwnd, source) } {
        Ok(t) => t,
        Err(_) => {
            let _ = unsafe { DestroyWindow(hwnd) };
            return None;
        }
    };
    let props = DWM_THUMBNAIL_PROPERTIES {
        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE,
        rcDestination: RECT { left: 0, top: 0, right: at.right - at.left, bottom: at.bottom - at.top },
        fVisible: true.into(),
        ..Default::default()
    };
    unsafe {
        let _ = DwmUpdateThumbnailProperties(thumb, &props);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        let _ = DwmFlush();
    }
    pump();
    let shot = capture(hwnd);
    let _ = unsafe { DwmUnregisterThumbnail(thumb) };
    match shot {
        Some((t, w, h)) => Some((t, w, h, hwnd)),
        None => {
            let _ = unsafe { DestroyWindow(hwnd) };
            None
        }
    }
}

/// The popup's swap chain, visual and target, kept alive while it draws.
struct Surface {
    chain: IDXGISwapChain1,
    _target: IDCompositionTarget,
    _visual: IDCompositionVisual,
}

fn surface(gpu: &Gpu, hwnd: HWND, w: u32, h: u32) -> windows::core::Result<Surface> {
    unsafe {
        let factory: IDXGIFactory2 = CreateDXGIFactory2(DXGI_CREATE_FACTORY_FLAGS(0))?;
        let desc = DXGI_SWAP_CHAIN_DESC1 {
            Width: w,
            Height: h,
            Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
            BufferCount: 2,
            Scaling: DXGI_SCALING_STRETCH,
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
            AlphaMode: DXGI_ALPHA_MODE_PREMULTIPLIED,
            ..Default::default()
        };
        let chain = factory.CreateSwapChainForComposition(&gpu.device, &desc, None)?;
        let target = gpu.dcomp.CreateTargetForHwnd(hwnd, true)?;
        let visual = gpu.dcomp.CreateVisual()?;
        visual.SetContent(&chain)?;
        target.SetRoot(&visual)?;
        gpu.dcomp.Commit()?;
        Ok(Surface { chain, _target: target, _visual: visual })
    }
}

/// Plays `p` as a Genie from one captured frame; Err gives `p` back, untouched, when it cannot (no capture: the window is
/// minimized, or capture is refused), for the strips of thumbnails to play instead.
pub(crate) fn animate(mut p: Play, cancelled: impl Fn() -> bool) -> Result<bool, Play> {
    // The window in sight now (going down from the bar, or already back and transparent for a restore or an open), or, minimized
    // already (from the app itself), its picture through a cover.
    let source = HWND(p.source as _);
    let (texture, tw, th, cover) = if unsafe { IsIconic(source) }.as_bool() {
        match capture_down(source, p.from) {
            Some((t, w, h, cover)) => (t, w, h, Some(cover)),
            None => return Err(p),
        }
    } else {
        match capture(source) {
            Some((t, w, h)) => (t, w, h, None),
            None => return Err(p),
        }
    };
    let drop_cover = |cover: Option<HWND>| {
        if let Some(c) = cover {
            let _ = unsafe { DestroyWindow(c) };
        }
    };
    let bound = popup_bound(p.from, p.to, monitor_of(source));
    let (w, h) = ((bound.right - bound.left).max(1) as u32, (bound.bottom - bound.top).max(1) as u32);
    let Some(hwnd) = popup(bound, POPUP_EX, false) else {
        drop_cover(cover);
        return Err(p);
    };
    let made = with_gpu(|gpu| unsafe {
        let source: ID2D1Bitmap1 = gpu.d2d.CreateBitmapFromDxgiSurface(&texture.cast::<IDXGISurface>()?, Some(&bitmap_props(false)))?;
        Ok((surface(gpu, hwnd, w, h)?, source))
    });
    let Some((surf, bitmap)) = made else {
        let _ = unsafe { DestroyWindow(hwnd) };
        drop_cover(cover);
        return Err(p);
    };
    let mut cover = cover;
    let mut start_cb = p.start.take();
    let mut run_start = || {
        if let Some(f) = start_cb.take() {
            f();
        }
    };
    let (d, b) = preset(p.kind);
    let s = spring(d, b);
    let (window_rect, button) = match p.kind {
        Kind::Minimize => (p.from, p.to),
        _ => (p.to, p.from),
    };
    let rows = strip_count(window_rect.bottom - window_rect.top);
    let begin = Instant::now();
    let mut frames = 0u32;
    let finished = loop {
        if cancelled() {
            break false;
        }
        let t = begin.elapsed();
        let done = s.settled(t.as_secs_f64());
        let progress = if done { 1.0 } else { s.at(t.as_secs_f64()) };
        let q = match p.kind {
            Kind::Minimize => progress,
            _ => 1.0 - progress,
        };
        let strips = genie_rows(window_rect, button, q.clamp(0.0, 1.0), rows);
        let alpha = opacity(p.kind, progress) as f32;
        let drawn = with_gpu(|gpu| unsafe {
            let back: IDXGISurface = surf.chain.GetBuffer(0)?;
            let target = gpu.d2d.CreateBitmapFromDxgiSurface(&back, Some(&bitmap_props(true)))?;
            gpu.d2d.SetTarget(&target);
            gpu.d2d.BeginDraw();
            gpu.d2d.Clear(Some(&D2D1_COLOR_F { r: 0.0, g: 0.0, b: 0.0, a: 0.0 }));
            for (i, row) in strips.iter().enumerate() {
                if row.right <= row.left || row.bottom <= row.top {
                    continue;
                }
                let band = |k: usize| th as f32 * k as f32 / rows as f32;
                let dest = D2D_RECT_F { left: (row.left - bound.left) as f32, top: (row.top - bound.top) as f32, right: (row.right - bound.left) as f32, bottom: (row.bottom - bound.top) as f32 };
                let src = D2D_RECT_F { left: 0.0, top: band(i), right: tw as f32, bottom: band(i + 1) };
                gpu.d2d.DrawBitmap(&bitmap, Some(&dest), alpha, D2D1_INTERPOLATION_MODE_LINEAR, Some(&src), None);
            }
            gpu.d2d.EndDraw(None, None)?;
            gpu.d2d.SetTarget(None);
            surf.chain.Present(1, DXGI_PRESENT(0)).ok()
        });
        if drawn.is_none() {
            break false;
        }
        if frames == 0 {
            let _ = unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
        }
        // The Genie is drawn now: the cover of a window minimized from the app goes.
        if frames == 1 {
            drop_cover(cover.take());
        }
        frames += 1;
        pump();
        // After two presented frames the copy is on screen for sure: the window may go under it.
        if frames == 2 {
            run_start();
        }
        if done || t > LONGEST {
            break true;
        }
    };
    run_start();
    drop_cover(cover.take());
    unsafe {
        let _ = ShowWindow(hwnd, SW_HIDE);
        let _ = DestroyWindow(hwnd);
    }
    Ok(finished)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::Foundation::COLORREF;
    use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowLongPtrW, GetWindowRect, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED};

    fn target() -> HWND {
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        let title: Vec<u16> = std::env::var("GENIE_TITLE").unwrap().encode_utf16().chain([0]).collect();
        unsafe { FindWindowW(None, windows::core::PCWSTR(title.as_ptr())) }.unwrap()
    }

    /// Live: a visible window and the same window at layered alpha 0 both give a frame.
    #[test]
    #[ignore]
    fn a_window_is_captured_also_while_transparent() {
        let hwnd = target();
        let begin = Instant::now();
        let shot = capture(hwnd);
        println!("visible: {:?} in {:?}", shot.as_ref().map(|s| (s.1, s.2)), begin.elapsed());
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as isize);
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 0, LWA_ALPHA);
            let begin = Instant::now();
            let hidden = capture(hwnd);
            println!("transparent: {:?} in {:?}", hidden.as_ref().map(|s| (s.1, s.2)), begin.elapsed());
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex);
            assert!(shot.is_some() && hidden.is_some());
        }
    }

    /// Live: a window minimized from the app itself genies from its picture through the cover, quickly; the direct capture of a
    /// minimized window took about 0.5 s.
    #[test]
    #[ignore]
    fn a_window_minimized_from_the_app_genies_from_its_picture() {
        use windows::Win32::Foundation::{LPARAM, WPARAM};
        use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, SC_MINIMIZE, SC_RESTORE, WM_SYSCOMMAND};
        let hwnd = target();
        let mut window = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut window) }.unwrap();
        let mid = (window.left + window.right) / 2;
        let button = RECT { left: mid - 40, top: window.bottom - 110, right: mid + 40, bottom: window.bottom - 30 };
        warm();
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_SYSCOMMAND, WPARAM(SC_MINIMIZE as usize), LPARAM(0));
        }
        std::thread::sleep(Duration::from_millis(300));
        let begin = Instant::now();
        let first = std::sync::Arc::new(std::sync::Mutex::new(None));
        let seen = first.clone();
        let result = animate(Play { source: hwnd.0 as isize, from: window, to: button, kind: Kind::Minimize, start: Some(Box::new(move || *seen.lock().unwrap() = Some(begin.elapsed()))) }, || false);
        println!("minimized: {:?}, drawing after {:?}, done in {:?}", result.as_ref().ok(), first.lock().unwrap(), begin.elapsed());
        assert!(matches!(result, Ok(true)));
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_SYSCOMMAND, WPARAM(SC_RESTORE as usize), LPARAM(0));
        }
    }

    /// Live: whether a topmost popup the size of the monitor, or 1 px short of it, makes Windows report a full-screen app (which
    /// turns on Do not disturb).
    #[test]
    #[ignore]
    fn a_monitor_sized_popup_reads_as_full_screen() {
        use windows::Win32::UI::Shell::SHQueryUserNotificationState;
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        let state = || unsafe { SHQueryUserNotificationState() }.map(|s| s.0).unwrap_or(-1);
        println!("before: {}", state());
        let monitor = RECT { left: 0, top: 0, right: 2880, bottom: 1800 };
        for (name, at) in [("whole", monitor), ("1px short", RECT { top: 1, ..monitor })] {
            let hwnd = popup(at, POPUP_EX, false).unwrap();
            let surf = with_gpu(|gpu| surface(gpu, hwnd, (at.right - at.left) as u32, (at.bottom - at.top) as u32)).unwrap();
            unsafe {
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
            std::thread::sleep(Duration::from_millis(400));
            println!("{name}: {}", state());
            drop(surf);
            unsafe {
                let _ = DestroyWindow(hwnd);
            }
            std::thread::sleep(Duration::from_millis(400));
        }
    }

    /// Live: the Genie of GENIE_TITLE into a button at the bottom middle and back, the window untouched; prints the frame rate.
    #[test]
    fn the_popup_never_covers_the_whole_monitor() {
        // Windows reads a topmost window over the whole monitor as a full-screen app and turns on Do not disturb.
        let monitor = RECT { left: 0, top: 0, right: 2880, bottom: 1800 };
        let maximized = RECT { left: -14, top: -14, right: 2894, bottom: 1814 };
        let button = RECT { left: 1400, top: 1720, right: 1480, bottom: 1790 };
        let b = popup_bound(maximized, button, monitor);
        assert!(b.left >= monitor.left && b.top >= monitor.top && b.right <= monitor.right && b.bottom <= monitor.bottom);
        assert_ne!(b, monitor);
        // A small window keeps its own bound.
        let small = RECT { left: 100, top: 100, right: 900, bottom: 700 };
        assert_eq!(popup_bound(small, button, monitor), RECT { left: 100, top: 100, right: 1480, bottom: 1790 });
    }

    #[test]
    fn a_window_gets_thin_strips_within_bounds() {
        assert_eq!(strip_count(1800), 600);
        assert_eq!(strip_count(900), 300);
        assert_eq!(strip_count(30), 40);
        assert_eq!(strip_count(4000), 600);
    }

    #[test]
    #[ignore]
    fn a_window_genies_on_the_gpu() {
        let hwnd = target();
        let mut window = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut window) }.unwrap();
        let mid = (window.left + window.right) / 2;
        let button = RECT { left: mid - 40, top: window.bottom - 110, right: mid + 40, bottom: window.bottom - 30 };
        for (kind, from, to) in [(Kind::Minimize, window, button), (Kind::Restore, button, window)] {
            let begin = Instant::now();
            let result = animate(Play { source: hwnd.0 as isize, from, to, kind, start: None }, || false);
            println!("{kind:?}: {:?} in {:?}", result.as_ref().ok(), begin.elapsed());
            assert!(matches!(result, Ok(true)));
        }
    }
}
