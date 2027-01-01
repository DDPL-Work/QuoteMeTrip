/** @vitest-environment jsdom */
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdaptiveSelect } from '@troublefree/ui';

function setMobileViewport(matches) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const VEHICLE_OPTIONS = [
  { value: 'sedan', label: 'Executive Sedan', description: 'Up to 3 passengers' },
  { value: 'vito', label: 'Mercedes Vito VIP', description: 'Up to 6 passengers' },
  { value: 'disabled_opt', label: 'Unavailable Limo', disabled: true },
  { value: 'sprinter', label: 'Mercedes Sprinter', description: 'Up to 16 passengers' },
];

describe('AdaptiveSelect', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  test('renders native select on desktop viewport', () => {
    setMobileViewport(false);
    const onValueChange = vi.fn();
    render(
      <AdaptiveSelect
        label="Vehicle Type"
        value="sedan"
        options={VEHICLE_OPTIONS}
        onValueChange={onValueChange}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Vehicle Type' });
    expect(select.tagName).toBe('SELECT');
    fireEvent.change(select, { target: { value: 'vito' } });
    expect(onValueChange).toHaveBeenCalledWith('vito');
  });

  test('mobile bottom sheet supports focus trap, Arrow/Home/End nav, Escape, and focus restoration', () => {
    setMobileViewport(true);
    const onValueChange = vi.fn();
    render(
      <AdaptiveSelect
        label="Vehicle Type"
        value="sedan"
        options={VEHICLE_OPTIONS}
        onValueChange={onValueChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Vehicle Type' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Vehicle Type' });
    expect(dialog).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    const closeBtn = screen.getByRole('button', { name: 'Close' });
    const options = screen.getAllByRole('option');
    const sedanOpt = options[0];
    const vitoOpt = options[1];
    const sprinterOpt = options[3];

    // Focus moved into dialog
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first focusable wraps to last enabled option
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(sprinterOpt);

    // Tab from last enabled option wraps back to close button
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    // ArrowDown / ArrowUp / Home / End navigate enabled options (skipping disabled)
    sedanOpt.focus();
    fireEvent.keyDown(sedanOpt, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(vitoOpt);

    fireEvent.keyDown(vitoOpt, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(sprinterOpt);

    fireEvent.keyDown(sprinterOpt, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(vitoOpt);

    fireEvent.keyDown(vitoOpt, { key: 'Home' });
    expect(document.activeElement).toBe(sedanOpt);

    fireEvent.keyDown(sedanOpt, { key: 'End' });
    expect(document.activeElement).toBe(sprinterOpt);

    // aria-selected preserved
    expect(sedanOpt).toHaveAttribute('aria-selected', 'true');
    expect(vitoOpt).toHaveAttribute('aria-selected', 'false');

    // Escape closes and restores focus to trigger + unlocks scroll
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  test('mobile search filters options and ArrowDown moves focus to first option', () => {
    setMobileViewport(true);
    const onValueChange = vi.fn();
    render(
      <AdaptiveSelect
        label="Airport Hub"
        value="sedan"
        searchable
        options={VEHICLE_OPTIONS}
        onValueChange={onValueChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Airport Hub' });
    fireEvent.click(trigger);

    const search = screen.getByRole('searchbox');
    expect(document.activeElement).toBe(search);

    fireEvent.change(search, { target: { value: 'Sprinter' } });
    const filtered = screen.getAllByRole('option');
    expect(filtered).toHaveLength(1);

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(filtered[0]);

    fireEvent.click(filtered[0]);
    expect(onValueChange).toHaveBeenCalledWith('sprinter');
    expect(document.activeElement).toBe(trigger);
  });
});
