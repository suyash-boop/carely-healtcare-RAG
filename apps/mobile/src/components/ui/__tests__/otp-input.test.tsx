import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { OtpInput, sanitizeCode } from '../otp-input';

describe('sanitizeCode', () => {
  it('keeps digits only and caps the length', () => {
    expect(sanitizeCode('48a2 91-3', 6)).toBe('482913');
    expect(sanitizeCode('1234567890', 6)).toBe('123456');
    expect(sanitizeCode('abc', 6)).toBe('');
  });
});

function Harness({ onComplete }: { onComplete: (code: string) => void }) {
  const [code, setCode] = useState('');
  return <OtpInput value={code} onChange={setCode} onComplete={onComplete} />;
}

describe('OtpInput', () => {
  it('shows each digit in its own box and reports the full code', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);
    const input = screen.getByLabelText('6-digit code');

    await fireEvent.changeText(input, '48a29');
    // The boxes only draw the code; screen readers read the hidden input instead.
    expect(screen.getByText('4', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('9', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('4')).toBeNull();
    expect(onComplete).not.toHaveBeenCalled();

    await fireEvent.changeText(input, '48a2913');
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('accepts a pasted code with spaces', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '123 456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });
});
