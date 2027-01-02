import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('Grunkr App UI flows', () => {
  it('supports Felles kontoer, versioning (draft -> diff -> publish -> history), removed Formue, and standalone Lån/Sparing calculators', async () => {
    render(<App />);

    // Initial load (cloud disabled in test mode)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Budsjett/i })).toBeInTheDocument();
    });

    // Confirm Formue tab is completely removed
    expect(screen.queryByRole('button', { name: 'Formue' })).not.toBeInTheDocument();

    // Switch to Felles kontoer and load sample setup
    fireEvent.click(screen.getAllByRole('button', { name: 'Felles kontoer' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Felles kontoer' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Last inn eksempeloppsett/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Navn på felleskonto FELLES BOLIG/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Navn på felleskonto FELLES BK/i })).toBeInTheDocument();
      expect(screen.getAllByText(/62\s482/).length).toBeGreaterThanOrEqual(1);
    });

    // Create a new draft version
    fireEvent.click(screen.getByRole('button', { name: /Nytt utkast/i }));
    const draftNameInput = screen.getByLabelText('Navn på utkast');
    fireEvent.change(draftNameInput, { target: { value: 'Utkast 2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'Opprett utkast' }));

    await waitFor(() => {
      expect(screen.getByText(/Utkast: Utkast 2027/i)).toBeInTheDocument();
    });

    // Edit Strøm in draft: 3 000 -> 4 000
    fireEvent.click(screen.getByRole('button', { name: /Totalbeløp for Strøm:/i }));
    const amountInput = screen.getByDisplayValue('3000');
    fireEvent.change(amountInput, { target: { value: '4000' } });
    fireEvent.keyDown(amountInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getAllByText(/63\s482/).length).toBeGreaterThanOrEqual(1);
    });

    // Open diff dialog and confirm exact +1 000 kr (+500 kr for BE & KL)
    fireEvent.click(screen.getByRole('button', { name: /Sammenlign med produksjon/i }));
    await waitFor(() => {
      expect(screen.getByText(/Påvirkning per person/i)).toBeInTheDocument();
      expect(screen.getAllByText(/\+1\s000\s*kr/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/\+500\s*kr/i).length).toBeGreaterThanOrEqual(2);
    });

    // Publish draft to production from diff dialog
    const publishTriggers = screen.getAllByRole('button', { name: 'Publiser til produksjon' });
    fireEvent.click(publishTriggers[publishTriggers.length - 1]);
    await waitFor(() => {
      expect(screen.getByText(/Publiser «Utkast 2027» til produksjon\?/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bekreft publisering' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Produksjon v2/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Historikk \(2\)/i })).toBeInTheDocument();
    });

    // Switch to standalone Lån calculator
    fireEvent.click(screen.getAllByRole('button', { name: 'Lån' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Lånekalkulator' })).toBeInTheDocument();
    });
    const serialBtn = screen.getByRole('button', { name: 'Serielån' });
    fireEvent.click(serialBtn);
    expect(serialBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /Lagre lån/i })).not.toBeInTheDocument();

    // Switch to standalone Sparing calculator
    fireEvent.click(screen.getAllByRole('button', { name: 'Sparing' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Spare- og investeringskalkulator' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Indeksfond/i })).toBeInTheDocument();
  }, 15000);
});
