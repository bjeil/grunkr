import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('Grunkr App UI flows', () => {
  it('supports Shared accounts sample data, multi-person budgets, loan calculator, savings, and net worth', async () => {
    render(<App />);

    // Initial load
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Budsjett/i })).toBeInTheDocument();
    });

    // Switch to Shared accounts and load sample setup (FELLES BOLIG & FELLES BK)
    fireEvent.click(screen.getAllByRole('button', { name: 'Shared accounts' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shared accounts' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Last inn eksempeloppsett/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Navn på felleskonto FELLES BOLIG/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Navn på felleskonto FELLES BK/i })).toBeInTheDocument();
      expect(screen.getAllByText(/62\s482/).length).toBeGreaterThanOrEqual(1);
    });

    // Switch back to Budgets and verify person switcher (BE, KL, AME) and shared account toggle
    fireEvent.click(screen.getAllByRole('button', { name: 'Budsjett' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Budsjett – BE' })).toBeInTheDocument();
    });

    // Toggle FELLES BOLIG off and verify checkbox responds
    const toggleBolig = screen.getByLabelText('Inkluder FELLES BOLIG i BE sitt budsjett');
    expect(toggleBolig).toBeChecked();
    fireEvent.click(toggleBolig);
    await waitFor(() => {
      expect(screen.getByLabelText('Inkluder FELLES BOLIG i BE sitt budsjett')).not.toBeChecked();
    });

    // Switch to KL budget
    fireEvent.click(screen.getByRole('button', { name: 'KL' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Budsjett – KL' })).toBeInTheDocument();
    });

    // Add a personal income inline for KL
    const incomeName = screen.getByLabelText('Navn på ny inntekt');
    const incomeAmount = screen.getByLabelText('Beløp for ny inntekt');
    fireEvent.change(incomeName, { target: { value: 'Fastlønn KL' } });
    fireEvent.change(incomeAmount, { target: { value: '42000' } });
    fireEvent.click(screen.getByLabelText('Legg til inntekt'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Navn for Fastlønn KL/i })).toBeInTheDocument();
    });

    // Switch to Lån
    fireEvent.click(screen.getAllByRole('button', { name: 'Lån' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Lånekalkulator' })).toBeInTheDocument();
    });

    // Toggle Serielån and expand amortization schedule
    const serialBtn = screen.getByRole('button', { name: 'Serielån' });
    fireEvent.click(serialBtn);
    expect(serialBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByText('Nedbetalingsplan (amortiseringstabell)'));
    expect(screen.getByRole('button', { name: 'Per termin' })).toBeInTheDocument();

    // Switch to Sparing and Formue
    fireEvent.click(screen.getAllByRole('button', { name: 'Sparing' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sparemål' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Formue' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Nettoformue' })).toBeInTheDocument();
    });
  });
});
