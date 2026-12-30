import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('Grunkr App UI flows', () => {
  it('allows adding and inline-editing a budget item, switching to loan calculator, savings, and net worth', async () => {
    render(<App />);

    // Wait for initial load
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Budsjett' })).toBeInTheDocument();
    });

    // Add a new income inline
    const incomeName = screen.getByLabelText('Navn på ny inntekt');
    const incomeAmount = screen.getByLabelText('Beløp for ny inntekt');
    fireEvent.change(incomeName, { target: { value: 'Fastlønn' } });
    fireEvent.change(incomeAmount, { target: { value: '40000' } });
    fireEvent.click(screen.getByLabelText('Legg til inntekt'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Navn for Fastlønn/i })).toBeInTheDocument();
    });

    // Inline-edit amount on the row
    fireEvent.click(screen.getByRole('button', { name: /Beløp for Fastlønn/i }));
    const editAmount = screen.getByLabelText('Beløp for Fastlønn');
    fireEvent.change(editAmount, { target: { value: '45000' } });
    fireEvent.keyDown(editAmount, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Beløp for Fastlønn.*45/i })).toBeInTheDocument();
    });

    // Switch to Lån
    const loanButtons = screen.getAllByRole('button', { name: 'Lån' });
    fireEvent.click(loanButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Lånekalkulator' })).toBeInTheDocument();
    });

    // Toggle Serielån
    const serialBtn = screen.getByRole('button', { name: 'Serielån' });
    fireEvent.click(serialBtn);
    expect(serialBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Første terminbeløp')).toBeInTheDocument();

    // Enter «Hva hvis» extra payment
    const extraInput = screen.getByLabelText('Ekstra innbetaling per termin (kr)');
    fireEvent.change(extraInput, { target: { value: '2000' } });
    await waitFor(() => {
      expect(screen.getByText('Spart totalt (rente + gebyr)')).toBeInTheDocument();
    });

    // Expand native <details> amortization schedule
    const summary = screen.getByText('Nedbetalingsplan (amortiseringstabell)');
    fireEvent.click(summary);
    expect(screen.getByRole('button', { name: 'Per termin' })).toBeInTheDocument();

    // Switch to Sparing
    fireEvent.click(screen.getAllByRole('button', { name: 'Sparing' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sparemål' })).toBeInTheDocument();
    });

    // Switch to Formue
    fireEvent.click(screen.getAllByRole('button', { name: 'Formue' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Nettoformue' })).toBeInTheDocument();
    });
  });
});
