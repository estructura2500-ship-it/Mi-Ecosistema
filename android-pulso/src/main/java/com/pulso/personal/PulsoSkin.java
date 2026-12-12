package com.pulso.personal;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.widget.Button;
import android.widget.TextView;

/** Native equivalents of the shared PULSO web colors and control geometry. */
final class PulsoSkin {
 static final int BG=0xffb9e7fc, PANEL=0xfff5fcff, PANEL2=0xffd9f2ff, PANEL3=0xffffffff;
 static final int STROKE=0xffa3cce2, TEXT=0xff113657, MUTED=0xff395e79;
 static final int BLUE=0xff056298, BLUE_SURFACE=0xffc3eaff, BLUE_STROKE=0xff78bddd;
 static final int GREEN=0xff12684f, GREEN_SURFACE=0xffd4f5e7, GREEN_STROKE=0xff78c9ab;
 static final int RED=0xffa52945, RED_SURFACE=0xffffedf2, RED_STROKE=0xffee9eae;

 private PulsoSkin(){}
 static int dp(Context ctx,int value){return Math.round(value*ctx.getResources().getDisplayMetrics().density);}
 static GradientDrawable card(Context ctx,int start,int end,int stroke,int radius){
  GradientDrawable shape=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{start,end});
  shape.setCornerRadius(dp(ctx,radius));
  shape.setStroke(dp(ctx,1),stroke);
  return shape;
 }
 static TextView label(Context ctx,String value,int size,int tint){
  TextView view=new TextView(ctx);
  view.setText(value);view.setTextSize(size);view.setTextColor(tint);view.setIncludeFontPadding(false);
  return view;
 }
 static Button button(Context ctx,String label,int size,int tint,int surface,int stroke){
  Button b=new Button(ctx);
  b.setAllCaps(false);b.setText(label);b.setTextColor(tint);b.setTextSize(size);b.setGravity(Gravity.CENTER);
  b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
  b.setIncludeFontPadding(false);b.setMinHeight(dp(ctx,48));b.setMinimumHeight(dp(ctx,48));
  b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(ctx,5),dp(ctx,5),dp(ctx,5),dp(ctx,5));
  b.setStateListAnimator(null);b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x337ba7ff),card(ctx,surface,surface,stroke,12),null));
  b.setHighlightColor(Color.TRANSPARENT);
  return b;
 }
}
