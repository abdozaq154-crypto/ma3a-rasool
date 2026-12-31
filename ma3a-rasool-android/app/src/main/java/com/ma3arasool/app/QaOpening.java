package com.ma3arasool.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.animation.PathInterpolator;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.core.graphics.PathParser;

/** Draws the approved opening directly above the loading WebView in phoneQa. */
final class QaOpening extends android.widget.FrameLayout {
    private static Path path(String d) { return PathParser.createPathFromPathData(d); }
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final LinearGradient gold = new LinearGradient(96,45,139,153,0xffffedba,0xffc8974a,Shader.TileMode.CLAMP);
    private final RadialGradient light = new RadialGradient(120,106,94,0x77ffe0a3,0x00ffe0a3,Shader.TileMode.CLAMP);
    private RadialGradient sky;
    private final Path arch = path("M39 151V93Q39 60 79 45Q103 36 120 12Q137 36 161 45Q201 60 201 93V151");
    private final Path inside = path("M46 148V93Q46 65 82 51Q107 41 120 24Q133 41 158 51Q194 65 194 93V148");

    private final Path tower = path("M60 146V116L58 111H61V93L59 89H62V78L65 61L68 78V89H71L69 93V111H72L70 116V145Z");
    private final Path dome = path("M85 139V128Q78 105 101 91Q119 79 120 71Q121 79 139 91Q162 105 155 128V139Z");
    private final Path crescent = path("M124 57A7 7 0 1 1 116 46A6 6 0 0 0 124 57Z");
    private final Path rim = path("M120 59V75M83 130H157");
    private final Path inlay = path("M120 83Q99 105 104 126M120 83Q141 105 136 126");
    private final Path book = path("M120 166Q86 126 22 144Q86 139 120 178Q154 139 218 144Q154 126 120 166Z");
    private final Path leaves = path("M120 185Q92 153 43 154M120 185Q148 153 197 154");
    private final RectF titleBounds = new RectF(-15,209,255,325);
    // Halo, arch, minarets, dome, book, crescent, wordmark. Each has its own pivot.
    private static final int CAPTION = 6;
    private static final int[] DELAY = {0, 15, 95, 150, 205, 335, 235};
    private static final int[] LENGTH = {920, 670, 475, 535, 605, 475, 420};
    private static final float[] WIDTH = {.55f, .82f, .90f, .84f, .22f, .42f, 1f};
    private static final float[] HEIGHT = {.55f, .82f, .32f, .64f, .60f, .42f, 1f};
    private static final float[] LIFT = {0, 10, 4, 8, 7, 12, 11};
    private static final float[] PIVOT = {106, 132, 146, 139, 178, 54, 58};
    private static final int HOLD_MS = 1350;
    private final PathInterpolator ease = new PathInterpolator(.20f,.72f,.22f,1f);
    private final Bitmap title;
    private final boolean motion = ValueAnimator.areAnimatorsEnabled();
    private long started;
    private boolean ready, skipped, closing;
    private final Runnable timeout = () -> { ready = true; skipped = true; maybeClose(); };

    QaOpening(Context context) {
        super(context);
        title = BitmapFactory.decodeResource(getResources(), R.drawable.qa_wordmark);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        setContentDescription("مع الرسول ﷺ في الدنيا والآخرة");
        setOnClickListener(v -> { skipped = true; maybeClose(); });
        setWillNotDraw(false);
        for (int i=0;i<=CAPTION;i++) {
            final int part=i;
            final boolean caption=i==CAPTION;
            View layer=new View(context) {
                @Override protected void onDraw(Canvas canvas) {
                    canvas.save();
                    canvas.scale(getWidth()/270f,getWidth()/270f);
                    canvas.translate(15,caption ? -209 : 0);
                    if (caption) {
                        fill(null,1);
                        canvas.drawBitmap(title,null,titleBounds,paint);
                    } else drawEmblem(canvas,part);
                    canvas.restore();
                }
            };
            addView(layer);
        }
        postDelayed(timeout, 6500);
    }

    void contentReady(WebView page) {
        if (closing || !isAttachedToWindow()) return;
        page.postVisualStateCallback(1, new WebView.VisualStateCallback() {
            @Override public void onComplete(long id) {
                ready = true;
                postOnAnimation(QaOpening.this::maybeClose);
            }
        });
    }

    private void maybeClose() {
        if (!ready || closing || !isAttachedToWindow()) return;
        if (!skipped && (started == 0 || SystemClock.uptimeMillis()-started < HOLD_MS)) return;
        closing = true;
        removeCallbacks(timeout);
        Runnable finish = () -> {
            if (getParent() instanceof ViewGroup) ((ViewGroup)getParent()).removeView(this);
        };
        if (!motion || skipped) finish.run();
        else animate().alpha(0).setDuration(135).withEndAction(finish).start();
    }

    @Override protected void onDetachedFromWindow() {
        removeCallbacks(timeout);
        super.onDetachedFromWindow();
    }
    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH) {
        if (w>0 && h>0) sky = new RadialGradient(w*.5f,h*.41f,Math.max(w,h)*.72f,
            new int[]{0xff2b4738,0xff1f3329,0xff13211a},null,Shader.TileMode.CLAMP);
    }
    @Override protected void onLayout(boolean changed,int l,int top,int r,int bottom) {
        float scale=Math.min(Math.min(getWidth()/400f,getHeight()/398f),getResources().getDisplayMetrics().density);
        int w=Math.round(270*scale), x=(getWidth()-w)/2, y=Math.round(getHeight()/2f-161*scale);
        for(int i=0;i<=CAPTION;i++){
            View layer=getChildAt(i);
            int h=Math.round((i==CAPTION?116:200)*scale);
            int at=y+(i==CAPTION?Math.round(209*scale):0);
            layer.layout(x,at,x+w,at+h);
            layer.setPivotX(w*.5f);
            layer.setPivotY(PIVOT[i]*scale);
            if(started==0 && motion){
                layer.setAlpha(i==0?.5f:0f);
                layer.setTranslationY(LIFT[i]*scale);
                layer.setScaleX(WIDTH[i]);
                layer.setScaleY(HEIGHT[i]);
            }
        }
    }
    private void stroke(Canvas canvas, Path shape, int color, float width) {
        paint.setStyle(Paint.Style.STROKE);
        paint.setShader(null);
        paint.setColor(color);
        paint.setStrokeWidth(width);
        canvas.drawPath(shape,paint);
    }
    private void fill(Shader shader,float progress) {
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(shader);
        paint.setAlpha((int)(255*progress));
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && started == 0) invalidate();
    }
    @Override protected void onDraw(Canvas c) {
        long now = SystemClock.uptimeMillis();
        if (started==0 && isShown() && hasWindowFocus()) {
            started=now;
            if (motion) for(int i=0;i<=CAPTION;i++){
                getChildAt(i).animate().alpha(1).translationY(0).scaleX(1).scaleY(1)
                    .setStartDelay(DELAY[i]).setDuration(LENGTH[i])
                    .setInterpolator(ease).start();
            }
            postDelayed(this::maybeClose,HOLD_MS);
        }
        fill(sky,1);
        c.drawPaint(paint);
    }

    // Static display lists keep path construction off the animation frames.
    private void drawEmblem(Canvas c, int part) {
        switch (part) {
            case 0:
                fill(light,1);
                c.drawCircle(120,106,94,paint);
                break;
            case 1:
                stroke(c,arch,0xfff3d99b,1.35f);
                stroke(c,inside,0x88f3d99b,1.35f);
                break;
            case 2:
                fill(gold,1);
                c.drawPath(tower,paint);
                c.translate(110,0);
                c.drawPath(tower,paint);
                break;
            case 3:
                fill(gold,1);
                c.drawPath(dome,paint);
                stroke(c,rim,0xffffde98,2);
                stroke(c,inlay,0x9bb5823b,1.4f);
                break;
            case 4:
                fill(null,1);
                paint.setColor(0xff243b2b);
                c.drawPath(book,paint);
                stroke(c,book,0xfff3d99b,2.8f);
                stroke(c,leaves,0xfff3d99b,2.8f);
                break;
            case 5:
                fill(gold,1);
                c.drawPath(crescent,paint);
                break;
        }
    }
}
