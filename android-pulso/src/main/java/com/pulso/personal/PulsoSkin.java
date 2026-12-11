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
 static final int BG=0xff070e1b, PANEL=0xff101d32, PANEL2=0xff14243c, PANEL3=0xff0b1629;
 static final int STROKE=0xff263b57, TEXT=0xfff3f7ff, MUTED=0xffa6b9d5;
 static final int BLUE=0xffafcaff, BLUE_SURFACE=0xff203959, BLUE_STROKE=0xff4267a1;
 static final int GREEN=0xff83e7c7, GREEN_SURFACE=0xff183a36, GREEN_STROKE=0xff37695e;
 static final int RED=0xffffa7b5, RED_SURFACE=0xff3b2436, RED_STROKE=0xff75475c;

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
