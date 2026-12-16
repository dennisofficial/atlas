#import <Cocoa/Cocoa.h>
#include <node_api.h>

@interface AtlasPaneInput : NSView
@property(nonatomic, copy) NSArray<NSValue *> *regions;
@end

@implementation AtlasPaneInput
- (NSView *)hitTest:(NSPoint)point {
  NSView *root = self.superview;
  NSPoint client = NSMakePoint(point.x, root.isFlipped ? point.y : NSHeight(root.bounds) - point.y);
  for (NSValue *region in self.regions) {
    if (NSPointInRect(client, region.rectValue)) return nil;
  }

  // Electron 45 puts the host and page WebContentsViewCocoa objects directly under the content view.
  // https://github.com/electron/electron/issues/49039
  BOOL passedHost = NO;
  for (NSView *view in root.subviews.reverseObjectEnumerator) {
    if (![view isKindOfClass:NSClassFromString(@"WebContentsViewCocoa")]) continue;
    if (!passedHost) {
      passedHost = YES;
      continue;
    }
    if (view.hiddenOrHasHiddenAncestor || !NSPointInRect(point, view.frame)) continue;
    return [view hitTest:point];
  }
  return nil;
}
@end

static napi_value route(napi_env env, napi_callback_info info) {
  napi_value args[2];
  size_t count = 2, length;
  void *handle;
  if (napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count != 2 ||
      napi_get_buffer_info(env, args[0], &handle, &length) != napi_ok || length != sizeof(void *)) {
    napi_throw_type_error(env, NULL, "Expected a native window handle");
    return NULL;
  }
  NSView *root = (__bridge NSView *)*(void **)handle;
  AtlasPaneInput *input = nil;
  for (NSView *view in root.subviews) {
    if ([view isKindOfClass:AtlasPaneInput.class]) input = (AtlasPaneInput *)view;
  }
  napi_valuetype type;
  napi_typeof(env, args[1], &type);
  if (type == napi_null) {
    [input removeFromSuperview];
    return NULL;
  }
  napi_typedarray_type kind;
  double *rects;
  if (napi_get_typedarray_info(env, args[1], &kind, &length, (void **)&rects, NULL, NULL) != napi_ok ||
      kind != napi_float64_array || length % 4 != 0) {
    napi_throw_type_error(env, NULL, "Expected hit rectangles");
    return NULL;
  }
  NSMutableArray *regions = [NSMutableArray array];
  for (size_t i = 0; i < length; i += 4) {
    NSRect rect = NSMakeRect(rects[i], rects[i+1], rects[i+2], rects[i+3]);
    [regions addObject:[NSValue valueWithRect:rect]];
  }
  if (!input) {
    input = [[AtlasPaneInput alloc] initWithFrame:root.bounds];
    input.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  }
  input.regions = regions;
  if (root.subviews.lastObject != input) [root addSubview:input positioned:NSWindowAbove relativeTo:nil];
  return NULL;
}

NAPI_MODULE_INIT() {
  napi_value fn;
  napi_create_function(env, "route", NAPI_AUTO_LENGTH, route, NULL, &fn);
  return fn;
}
