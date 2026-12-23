import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ReelModal from '../components/ReelModal';

vi.mock('../supabaseClient', () => ({ supabase: null }));

const reel = {
  id: 'r1',
  title: 'My Reel',
  created_at: '2026-06-06T00:00:00Z',
  extracted_json: {
    core_topic: 'AI Tools',
    key_takeaway: 'Automate everything',
    action_items: ['Step one'],
    tools_or_resources: ['Groq'],
  },
};

const noop = () => {};

function renderModal(overrides = {}) {
  return render(
    <ReelModal
      reel={reel}
      onClose={noop}
      checkedActions={{}}
      toggleCheckAction={noop}
      handleDelete={noop}
      {...overrides}
    />
  );
}

describe('ReelModal', () => {
  it('offers a useful alternative for non-video posts without displaying downloader logs', () => {
    const onRetry = vi.fn();
    renderModal({ onRetry, reel: { id: 'post', status: 'unsupported_format', error: 'No video formats found! traceback' } });
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Instagram post');
    expect(screen.getByText(/paste the caption/i)).toBeInTheDocument();
    expect(screen.queryByText(/traceback/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry video download' }));
    expect(onRetry).toHaveBeenCalledWith('post', expect.anything());
  });

  it('renders title, takeaway, action items and tools', () => {
    renderModal();
    expect(screen.getByText('My Reel')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Key takeaways' })).toHaveTextContent('Automate everything');
    expect(screen.getByText('Step one')).toBeInTheDocument();
    expect(screen.getByText('Groq')).toBeInTheDocument();
  });

  it('shows every takeaway before the source, with checkboxes only for steps', () => {
    renderModal({ reel: {
      ...reel,
      raw_transcript: 'The full transcript is here.',
      extracted_json: {
        key_takeaway: 'Free plans allow 10 exports.\r\n\r\nSVG exports require a paid plan.',
        action_items: ['Open the export menu'],
      },
    } });
    const takeaways = screen.getByRole('region', { name: 'Key takeaways' });
    expect(within(takeaways).getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Free plans allow 10 exports.', 'SVG exports require a paid plan.',
    ]);
    expect(within(takeaways).queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Open the export menu' })).toBeInTheDocument();
    expect(takeaways.compareDocumentPosition(screen.getByText('Transcript')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps literal reference lines and only links to URLs present in the source', () => {
    renderModal({ reel: {
      ...reel, post_caption: '1. Blue (3447AA) + Pink (FBEAEB)\nGo to https://example.org/free.\nhttps://example.org/free',
      extracted_json: { tools_or_resources: ['https://example.org/invented'] },
    } });
    expect(screen.getByText(/Blue .*3447AA/).closest('details')).toBeNull();
    expect(screen.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['https://example.org/free']);
    expect(screen.queryByText(/invented/)).toBeNull();
  });

  it('calls onClose when the overlay is clicked', () => {
    const onClose = vi.fn();
    const { container } = renderModal({ onClose });
    fireEvent.click(container.querySelector('.modal-overlay'));
    expect(onClose).toHaveBeenCalled();
  });
});
