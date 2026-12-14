#import <AppKit/AppKit.h>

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

void setPipVisible(NSWindow *host, bool visible) {
    dispatch_sync(dispatch_get_main_queue(), ^{
        static HorsePipPanel *panel;
        if (visible) {
            panel = [[HorsePipPanel alloc] initWithContentRect:host.frame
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
        } else if (panel) {
            [panel orderOut:nil];
            [host setFrameOrigin:panel.frame.origin];
            NSView *content = panel.contentView;
            panel.contentView = nil;
            host.contentView = content;
            panel = nil;
        }
    });
}
