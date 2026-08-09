import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useLongPress } from "@/hooks/useLongPress";

describe("useLongPress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires onLongPress after the hold delay", () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    expect(onLongPress).not.toHaveBeenCalled();
    expect(result.current.pressing).toBe(true);

    act(() => vi.advanceTimersByTime(2000));
    expect(onLongPress).toHaveBeenCalledTimes(1);

    act(() => result.current.onPointerUp());
  });

  it("does not fire when the pointer is released early", () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    act(() => vi.advanceTimersByTime(1000));
    act(() => result.current.onPointerUp());

    act(() => vi.advanceTimersByTime(2000));
    expect(onLongPress).not.toHaveBeenCalled();
    expect(result.current.pressing).toBe(false);
  });

  it("cancels the hold when the pointer leaves the element", () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    act(() => result.current.onPointerLeave());

    act(() => vi.advanceTimersByTime(2000));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("suppresses only the click that follows a completed long-press", () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    act(() => vi.advanceTimersByTime(2000));
    act(() => result.current.onPointerUp());

    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const click = { preventDefault, stopPropagation };

    // The click following the long-press is swallowed…
    act(() => result.current.suppressClick(click));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);

    // …but subsequent normal clicks pass through untouched.
    act(() => result.current.suppressClick(click));
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it("clears the pending timer when unmounted mid-hold", () => {
    const onLongPress = vi.fn();
    const { result, unmount } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    act(() => vi.advanceTimersByTime(1000));

    unmount();
    act(() => vi.advanceTimersByTime(2000));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("does not suppress a normal quick click", () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress }));

    act(() => result.current.onPointerDown());
    act(() => result.current.onPointerUp());

    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    act(() => result.current.suppressClick({ preventDefault, stopPropagation }));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });
});
