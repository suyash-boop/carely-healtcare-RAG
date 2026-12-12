import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { Avatar } from '../avatar';
import { Chip } from '../chip';
import { ChoiceChips } from '../choice-chips';
import { IconButton } from '../icon-button';
import { ToggleCard } from '../toggle-card';

describe('IconButton', () => {
  it('is a named button, and small ones reach 44pt with hit slop', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="close" label="Close" size={36} onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button.props.hitSlop).toBe(4);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('can carry a hint and say it is disabled', async () => {
    await render(<IconButton icon="send" label="Send" hint="Sends your message" disabled onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Send' });
    expect(button.props.accessibilityHint).toBe('Sends your message');
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('Chip', () => {
  it('reads out as selected when it is a filter, with a 44pt touch area', async () => {
    await render(<Chip label="Cardiology" selected onPress={() => undefined} />);
    const chip = screen.getByRole('button', { name: 'Cardiology' });
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    // A small chip is 26pt tall: 9pt of slop above and below.
    expect(chip.props.hitSlop).toMatchObject({ top: 9, bottom: 9 });
  });

  it('is plain text when it does nothing', async () => {
    await render(<Chip label="Verified" tone="verified" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Verified')).toBeTruthy();
  });
});

describe('ToggleCard', () => {
  it('is a switch that reports whether it is on', async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <ToggleCard title="I have no known allergies" value={on} onChange={setOn} testID="none" />;
    }
    await render(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'I have no known allergies' });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(toggle);
    expect(screen.getByRole('switch', { name: 'I have no known allergies' }).props.accessibilityState).toMatchObject({ checked: true });
  });
});

describe('ChoiceChips', () => {
  it('gives each pill a radio role, a selected state and a testID', async () => {
    const onChange = jest.fn();
    await render(
      <ChoiceChips
        label="Sex"
        testID="sex"
        value="female"
        onChange={onChange}
        choices={[
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Female' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole('radio', { name: 'Male' }).props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByTestId('sex-male'));
    expect(onChange).toHaveBeenCalledWith('male');
  });
});

describe('Avatar', () => {
  it('is an image named after the person', async () => {
    await render(<Avatar name="Asha Rao" />);
    expect(screen.getByRole('image', { name: 'Asha Rao' })).toBeTruthy();
  });

  it('is hidden from screen readers when decorative', async () => {
    await render(<Avatar name="Asha Rao" decorative />);
    expect(screen.queryByRole('image', { name: 'Asha Rao' })).toBeNull();
  });
});
