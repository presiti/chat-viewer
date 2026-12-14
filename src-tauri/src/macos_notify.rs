//! macOS: show notification banners while Chat Viewer is the frontmost app.
//!
//! The notification plugin goes through mac-notification-sys, which delivers with `NSUserNotificationCenter` and
//! installs its own `NotificationCenterDelegate`. That delegate does not implement
//! `userNotificationCenter:shouldPresentNotification:`, and without it macOS only files a notification from the
//! frontmost app in Notification Center, with no banner (the settings test button, or a message in another channel
//! while the window is active). Adding the method to that class at startup makes it answer YES.

use objc2::ffi;
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::sel;

unsafe extern "C-unwind" fn should_present(_this: *mut AnyObject, _cmd: Sel, _center: *mut AnyObject, _notification: *mut AnyObject) -> Bool {
    Bool::YES
}

/// Call once at startup, before the first notification is shown.
pub fn present_while_frontmost() {
    let Some(cls) = AnyClass::get(c"NotificationCenterDelegate") else {
        log::warn!("NotificationCenterDelegate not found; banners stay hidden while the app is frontmost");
        return;
    };
    // BOOL is `bool` ("B") on Apple silicon and `signed char` ("c") on Intel.
    #[cfg(target_arch = "aarch64")]
    let types = c"B@:@@";
    #[cfg(not(target_arch = "aarch64"))]
    let types = c"c@:@@";
    let imp: Imp = unsafe {
        std::mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject) -> Bool, Imp>(should_present)
    };
    let sel = sel!(userNotificationCenter:shouldPresentNotification:);
    let added = unsafe { ffi::class_addMethod(cls as *const AnyClass as *mut AnyClass, sel, imp, types.as_ptr()) };
    if !added.as_bool() {
        log::info!("NotificationCenterDelegate already answers shouldPresentNotification");
    }
}

/// Plays a stock sound (`Ping`, `Glass`, ...) inside this process. Spawning `afplay` costs about 0.9 s before the
/// first sample because it has to open the audio device itself; NSSound goes through the running sound server.
pub fn play_stock_sound(name: &str) -> bool {
    use objc2_app_kit::NSSound;
    use objc2_foundation::NSString;
    let Some(sound) = NSSound::soundNamed(&NSString::from_str(name)) else { return false };
    let ok = sound.play();
    std::mem::forget(sound); // NSSound caches named sounds; dropping our handle mid-playback would cut it off
    ok
}
