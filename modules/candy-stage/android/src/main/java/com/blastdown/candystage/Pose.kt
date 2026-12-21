package com.blastdown.candystage

import android.view.View
import kotlin.math.exp
import kotlin.math.sin

/** How far one real cell is from its resting place. */
internal class Pose {
  private var x = 0f
  private var y = 0f
  private var w = 1f
  private var h = 1f
  private var alpha = 1f

  fun reset() {
    x = 0f
    y = 0f
    w = 1f
    h = 1f
    alpha = 1f
  }

  fun add(nudge: Nudge, t: Float) {
    when (nudge.kind) {
      Push.HOP -> {
        if (t < 0) return
        val wave = exp(-t / 130) * sin(t / 34)
        x += nudge.dx * nudge.power * wave
        y += nudge.dy * nudge.power * wave
        w += nudge.power / 60 * wave
        h -= nudge.power / 60 * wave
      }
      Push.LAND -> {
        w *= along(LAND_W, t)
        h *= along(LAND_H, t)
        y += along(LAND_Y, t)
      }
      Push.DROP -> {
        if (t < 0) alpha = 0f
        val grow = along(DROP_SIZE, t)
        w *= grow
        h *= grow
        y += along(DROP_Y, t)
      }
    }
  }

  /** A block in a line that is about to clear cannot keep still. */
  fun tremble(row: Int, column: Int, clock: Float) {
    y += sin(clock / 70 + column * 0.9f + row) * 1.1f
  }

  fun applyTo(view: View, unit: Float) {
    view.translationX = x * unit
    view.translationY = y * unit
    view.scaleX = w
    view.scaleY = h
    view.alpha = alpha
  }

  private companion object {
    val LAND_W = floatArrayOf(0f, 1.1f, 55f, 1.13f, 120f, 0.96f, 190f, 1f)
    val LAND_H = floatArrayOf(0f, 1.14f, 55f, 0.84f, 120f, 1.06f, 190f, 1f)
    val LAND_Y = floatArrayOf(0f, -5f, 55f, 2.5f, 120f, -1.2f, 190f, 0f)
    val DROP_SIZE = floatArrayOf(0f, 1.7f, 110f, 0.9f, 170f, 1.05f, 230f, 1f)
    val DROP_Y = floatArrayOf(0f, -26f, 110f, 0f)
  }
}
