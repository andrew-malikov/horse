#import <AVKit/AVKit.h>
#import <AVFoundation/AVFoundation.h>

// Bun's threadsafe callback runs later on its JS thread, after the autorelease pool drains.
void videoPoster(const char *src, unsigned int request, void (*done)(unsigned int, char *)) {
    @autoreleasepool {
        NSURL *url = [NSURL URLWithString:@(src)];
        AVAssetImageGenerator *generator = [AVAssetImageGenerator
            assetImageGeneratorWithAsset:[AVURLAsset URLAssetWithURL:url options:nil]];
        generator.appliesPreferredTrackTransform = YES;
        generator.maximumSize = CGSizeMake(800, 576);
        [generator generateCGImageAsynchronouslyForTime:kCMTimeZero
            completionHandler:^(CGImageRef image, CMTime time, NSError *error) {
                NSBitmapImageRep *bitmap = image ? [[NSBitmapImageRep alloc] initWithCGImage:image] : nil;
                NSData *jpeg = [bitmap representationUsingType:NSBitmapImageFileTypeJPEG
                    properties:@{NSImageCompressionFactor: @0.8}];
                done(request, jpeg ? strdup([jpeg base64EncodedStringWithOptions:0].UTF8String) : NULL);
            }];
    }
}

static char playbackContext;
static const CGFloat headerHeight = 40;

static NSRect videoFrame(NSWindow *host, NSSize size) {
    NSSize bounds = host.contentView.bounds.size;
    NSRect limits = NSMakeRect(0, 0, MIN(960, bounds.width * 0.95),
        MIN(720, MAX(1, bounds.height * 0.9 - headerHeight)));
    if (size.width <= 0 || size.height <= 0) return limits;
    NSSize fit = AVMakeRectWithAspectRatioInsideRect(size, limits).size;
    return NSMakeRect(0, 0, round(fit.width), round(fit.height));
}

@interface HorseVideoSheet : NSPanel
@property(nonatomic, strong) AVPlayerView *video;
@property(nonatomic, strong) NSImageView *poster;
@end

@implementation HorseVideoSheet
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object
                        change:(NSDictionary *)change context:(void *)context {
    if (context != &playbackContext) {
        [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
        return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        AVPlayerItem *item = self.video.player.currentItem;
        if (!self.sheetParent || !self.poster) return;
        if (!self.video.readyForDisplay && item.status != AVPlayerItemStatusFailed) return;
        [self.poster removeFromSuperview];
        self.poster = nil;
    });
}

- (void)cancelOperation:(id)sender {
    [self.sheetParent endSheet:self];
}
@end

void playVideo(NSWindow *host, const char *src, const char *name, const void *poster, unsigned int length) {
    @autoreleasepool {
        NSURL *url = [NSURL URLWithString:@(src)];
        NSString *filename = @(name);
        NSData *jpeg = [NSData dataWithBytes:poster length:length];
        dispatch_async(dispatch_get_main_queue(), ^{
            if (host.attachedSheet) return;
            // The preview already has the track's rotation applied, before AVPlayer knows its size.
            NSImage *image = [[NSImage alloc] initWithData:jpeg];
            NSRect frame = videoFrame(host, image.size);
            NSRect bounds = NSMakeRect(0, 0, frame.size.width, frame.size.height + headerHeight);
            HorseVideoSheet *sheet = [[HorseVideoSheet alloc] initWithContentRect:bounds
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskFullSizeContentView
                backing:NSBackingStoreBuffered defer:NO];
            sheet.titlebarAppearsTransparent = YES;
            sheet.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
            sheet.backgroundColor = NSColor.blackColor;
            sheet.video = [[AVPlayerView alloc] initWithFrame:frame];
            sheet.video.showsFullScreenToggleButton = YES;
            sheet.video.player = [AVPlayer playerWithURL:url];
            [sheet.contentView addSubview:sheet.video];
            sheet.poster = [[NSImageView alloc] initWithFrame:frame];
            sheet.poster.imageScaling = NSImageScaleProportionallyUpOrDown;
            sheet.poster.image = image;
            [sheet.contentView addSubview:sheet.poster];
            NSTextField *title = [NSTextField labelWithString:filename];
            title.translatesAutoresizingMaskIntoConstraints = NO;
            title.lineBreakMode = NSLineBreakByTruncatingMiddle;
            title.font = [NSFont systemFontOfSize:13 weight:NSFontWeightMedium];
            title.toolTip = filename;
            NSButton *close = [NSButton buttonWithImage:[NSImage imageWithSystemSymbolName:@"xmark"
                accessibilityDescription:@"Close video"] target:sheet action:@selector(cancelOperation:)];
            close.translatesAutoresizingMaskIntoConstraints = NO;
            close.bezelStyle = NSBezelStyleCircular;
            close.showsBorderOnlyWhileMouseInside = YES;
            close.contentTintColor = NSColor.secondaryLabelColor;
            close.keyEquivalent = @"\e";
            NSView *content = sheet.contentView;
            [content addSubview:title];
            [content addSubview:close];
            [NSLayoutConstraint activateConstraints:@[
                [content.widthAnchor constraintEqualToConstant:frame.size.width],
                [title.leadingAnchor constraintEqualToAnchor:content.leadingAnchor constant:14],
                [title.trailingAnchor constraintEqualToAnchor:close.leadingAnchor constant:-8],
                [title.centerYAnchor constraintEqualToAnchor:close.centerYAnchor],
                [close.topAnchor constraintEqualToAnchor:content.topAnchor constant:4],
                [close.trailingAnchor constraintEqualToAnchor:content.trailingAnchor constant:-8],
                [close.widthAnchor constraintEqualToConstant:32],
                [close.heightAnchor constraintEqualToConstant:32],
            ]];
            AVPlayerItem *item = sheet.video.player.currentItem;
            id monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown
                handler:^NSEvent *(NSEvent *event) {
                    if (event.window != host || host.attachedSheet != sheet) return event;
                    [host endSheet:sheet];
                    return nil;
                }];
            [host beginSheet:sheet completionHandler:^(NSModalResponse result) {
                [NSEvent removeMonitor:monitor];
                [sheet.video removeObserver:sheet forKeyPath:@"readyForDisplay" context:&playbackContext];
                [item removeObserver:sheet forKeyPath:@"status" context:&playbackContext];
                // AppKit still draws the sheet during dismissal. Keep the paused frame attached.
                [sheet.video.player pause];
            }];
            [sheet.video addObserver:sheet forKeyPath:@"readyForDisplay"
                options:NSKeyValueObservingOptionInitial context:&playbackContext];
            [item addObserver:sheet forKeyPath:@"status"
                options:NSKeyValueObservingOptionInitial context:&playbackContext];
            [sheet.video.player play];
        });
    }
}
