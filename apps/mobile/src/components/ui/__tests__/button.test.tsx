import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from '../button';

describe('Button', () => {
  it('is announced as a button with its title and calls onPress', async () => {
    const onPress = jest.fn();
    await render(<Button title="Confirm booking" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Confirm booking' });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores presses while loading and says it is busy', async () => {
    const onPress = jest.fn();
    await render(<Button title="Sending" onPress={onPress} loading />);
    const button = screen.getByRole('button', { name: 'Sending' });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  });
});
