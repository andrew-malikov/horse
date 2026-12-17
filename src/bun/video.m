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

static char presentationSizeContext;

static NSRect videoLimits(NSWindow *host) {
    NSSize bounds = host.contentView.bounds.size;
    return NSMakeRect(0, 0, MIN(960, bounds.width * 0.95), MIN(720, bounds.height * 0.9));
}

@interface HorseVideoSheet : NSPanel
@property(nonatomic, strong) AVPlayerView *video;
@end

@implementation HorseVideoSheet
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object
                        change:(NSDictionary *)change context:(void *)context {
    if (context != &presentationSizeContext) {
        [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
        return;
    }
    // AVFoundation reports the displayed size after applying the track's rotation.
    dispatch_async(dispatch_get_main_queue(), ^{
        CGSize size = self.video.player.currentItem.presentationSize;
        if (!self.sheetParent || size.width <= 0 || size.height <= 0) return;
        NSSize fit = AVMakeRectWithAspectRatioInsideRect(size, videoLimits(self.sheetParent)).size;
        [self setContentSize:NSMakeSize(round(fit.width), round(fit.height))];
    });
}

- (void)cancelOperation:(id)sender {
    [self.sheetParent endSheet:self];
}
@end

void playVideo(NSWindow *host, const char *src) {
    @autoreleasepool {
        NSURL *url = [NSURL URLWithString:@(src)];
        dispatch_async(dispatch_get_main_queue(), ^{
            if (host.attachedSheet) return;
            NSRect frame = videoLimits(host);
            HorseVideoSheet *sheet = [[HorseVideoSheet alloc] initWithContentRect:frame
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskFullSizeContentView
                backing:NSBackingStoreBuffered defer:NO];
            sheet.titlebarAppearsTransparent = YES;
            sheet.backgroundColor = NSColor.blackColor;
            sheet.video = [[AVPlayerView alloc] initWithFrame:frame];
            sheet.video.showsFullScreenToggleButton = YES;
            sheet.video.player = [AVPlayer playerWithURL:url];
            sheet.contentView = sheet.video;
            NSButton *close = [NSButton buttonWithImage:[NSImage imageWithSystemSymbolName:@"xmark.circle.fill"
                accessibilityDescription:@"Close video"] target:sheet action:@selector(cancelOperation:)];
            close.translatesAutoresizingMaskIntoConstraints = NO;
            close.imageScaling = NSImageScaleProportionallyUpOrDown;
            close.bordered = NO;
            close.contentTintColor = NSColor.whiteColor;
            close.keyEquivalent = @"\e";
            NSView *overlay = sheet.video.contentOverlayView;
            [overlay addSubview:close];
            [NSLayoutConstraint activateConstraints:@[
                [close.topAnchor constraintEqualToAnchor:overlay.topAnchor constant:12],
                [close.trailingAnchor constraintEqualToAnchor:overlay.trailingAnchor constant:-12],
                [close.widthAnchor constraintEqualToConstant:32],
                [close.heightAnchor constraintEqualToConstant:32],
            ]];
            AVPlayerItem *item = sheet.video.player.currentItem;
            [host beginSheet:sheet completionHandler:^(NSModalResponse result) {
                [item removeObserver:sheet forKeyPath:@"presentationSize" context:&presentationSizeContext];
                [sheet.video.player pause];
                sheet.video.player = nil;
            }];
            [item addObserver:sheet forKeyPath:@"presentationSize"
                options:NSKeyValueObservingOptionInitial context:&presentationSizeContext];
            [sheet.video.player play];
        });
    }
}
