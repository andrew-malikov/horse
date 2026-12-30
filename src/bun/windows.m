#import <AppKit/AppKit.h>

static NSEvent *titleBarPress;

void configureMainWindow(NSWindow *window) {
    dispatch_sync(dispatch_get_main_queue(), ^{
        window.minSize = NSMakeSize(640, window.minSize.height);

        // A transparent macOS title bar still lets AppKit start a drag independently
        // of Electrobun. Decide from the initial press, before NSWindow handles it.
        __weak NSWindow *main = window;
        window.movable = NO;
        NSEventMask mask = NSEventMaskLeftMouseDown | NSEventMaskLeftMouseUp;
        [NSEvent addLocalMonitorForEventsMatchingMask:mask handler:^NSEvent *(NSEvent *event) {
            titleBarPress = nil;
            NSWindow *target = main;
            if (target && event.window == target && event.type == NSEventTypeLeftMouseDown) {
                // Match the 80 x 40 traffic light area in App.tsx.
                NSRect controls = NSMakeRect(0, NSHeight(target.frame) - 40, 80, 40);
                target.movable = NSPointInRect(event.locationInWindow, controls);
                if (!target.movable && event.locationInWindow.y >= NSMinY(controls)) {
                    titleBarPress = event;
                }
            }
            return event;
        }];
    });
}

// Only the web view knows which part of the title bar is clear of controls.
void startWindowDrag(NSWindow *window) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSEvent *press = titleBarPress;
        titleBarPress = nil;
        if (press.window != window || !(NSEvent.pressedMouseButtons & 1)) return;
        window.movable = YES;
        [window performWindowDragWithEvent:press];
    });
}

// Electrobun creates an NSWindow. Only an NSPanel can receive clicks without
// activating Horse. Keep the browser owned by Electrobun and borrow its view.
@interface HorsePipPanel : NSPanel
@property(nonatomic, strong) NSEvent *press;
@end

@implementation HorsePipPanel
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }

- (void)sendEvent:(NSEvent *)event {
    if (event.type == NSEventTypeLeftMouseDown) self.press = event;
    if (event.type == NSEventTypeLeftMouseUp) self.press = nil;
    if (event.type == NSEventTypeLeftMouseDragged && self.press) {
        [self performWindowDragWithEvent:self.press];
        self.press = nil;
        return;
    }
    [super sendEvent:event];
}
@end

// Report the panel's state after showing or just before hiding it.
bool setPipVisible(NSWindow *host, bool visible) {
    __block bool onScreen = false;
    dispatch_sync(dispatch_get_main_queue(), ^{
        static HorsePipPanel *panel;
        if (visible) {
            // The hidden host remembers the last drag, even across display changes.
            NSRect frame = host.frame;
            NSScreen *screen = host.screen ?: NSScreen.mainScreen;
            if (screen && !NSPointInRect(NSMakePoint(NSMidX(frame), NSMidY(frame)), screen.visibleFrame)) {
                NSRect area = screen.visibleFrame;
                frame.origin = NSMakePoint(NSMaxX(area) - NSWidth(frame) - 24, NSMinY(area) + 24);
            }
            panel = [[HorsePipPanel alloc] initWithContentRect:frame
                styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                backing:NSBackingStoreBuffered defer:NO];
            panel.hidesOnDeactivate = NO;
            panel.level = NSFloatingWindowLevel;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
                NSWindowCollectionBehaviorFullScreenAuxiliary;
            NSView *content = host.contentView;
            host.contentView = nil;
            panel.contentView = content;
            [panel orderFrontRegardless];
        }
        onScreen = panel.visible && panel.onActiveSpace && panel.screen != nil;
        if (!visible && panel) {
            [panel orderOut:nil];
            [host setFrameOrigin:panel.frame.origin];
            NSView *content = panel.contentView;
            panel.contentView = nil;
            host.contentView = content;
            panel = nil;
        }
    });
    return onScreen;
}
