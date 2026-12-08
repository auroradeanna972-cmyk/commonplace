// Commonplace for Windows (8d): a window round the live site, so it updates on its own
// and keeps working offline through the site's own offline copy. Pages, ink and the
// pen work exactly as in Edge (the same engine, WebView2). Notes stay in this app's
// own folder, apart from Edge's, so clearing Edge never touches them.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const HOME: &str = "https://auroradeanna972-cmyk.github.io/commonplace/";

/// Commonplace's own pages (and the in-page files it makes) stay in the window.
fn ours(url: &Url) -> bool {
    url.as_str().starts_with(HOME) || matches!(url.scheme(), "blob" | "data" | "about")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let links = app.handle().clone();
            let popups = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(HOME.parse().expect("home address")))
                .title("Commonplace")
                .inner_size(1200.0, 820.0)
                .min_inner_size(420.0, 520.0)
                // Tells the site it's in the Windows app (Settings then says where the notes are kept).
                .initialization_script("window.__COMMONPLACE_WINDOWS__ = true;")
                // Links to other sites open in your browser.
                .on_navigation(move |url| {
                    if ours(url) {
                        return true;
                    }
                    let _ = links.opener().open_url(url.as_str(), None::<&str>);
                    false
                })
                .on_new_window(move |url, _| {
                    let _ = popups.opener().open_url(url.as_str(), None::<&str>);
                    NewWindowResponse::Deny
                })
                // Backups and exports: Windows' own "Save as", starting with the app's file name.
                .on_download(|webview, event| match event {
                    DownloadEvent::Requested { destination, .. } => {
                        let name = destination
                            .file_name()
                            .map(|n| n.to_string_lossy().into_owned())
                            .unwrap_or_else(|| "commonplace.json".into());
                        let mut dialog = rfd::FileDialog::new().set_title("Save").set_file_name(&name);
                        if let Ok(dir) = webview.path().download_dir() {
                            dialog = dialog.set_directory(dir);
                        }
                        // Keep the file's ending (.json or .csv), so it opens in the right app later.
                        if let Some(ext) = std::path::Path::new(&name).extension().and_then(|e| e.to_str()) {
                            dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
                        }
                        match dialog.save_file() {
                            Some(path) => {
                                *destination = path;
                                true
                            }
                            None => false,
                        }
                    }
                    _ => true,
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Commonplace couldn't start");
}
