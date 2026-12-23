import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ReelCard from '../components/ReelCard';

const doneReel = {
  id: 'r1',
  title: 'Done Reel',
  status: 'done',
  created_at: '2026-06-06T00:00:00Z',
  extracted_json: { core_topic: 'Topic', key_takeaway: 'Takeaway', action_items: ['a', 'b'] },
};

const pendingReel = { id: 'r2', title: 'Queued Reel', status: 'processing', url: 'https://x/reel/1/' };

describe('ReelCard', () => {
  it('renders a full card for done reels and fires onSelect', () => {
    const onSelect = vi.fn();
    render(<ReelCard reel={doneReel} onSelect={onSelect} handleDelete={() => {}} />);
    expect(screen.getByText('Done Reel')).toBeInTheDocument();
    expect(screen.getByText('0/2 steps')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Done Reel'));
    expect(onSelect).toHaveBeenCalledWith(doneReel);
  });

  it('leads with the topic and has no checklist for an empty action list', () => {
    render(<ReelCard reel={{ ...doneReel, title: 'Video by someone', extracted_json: { core_topic: 'Six colors' } }} />);
    expect(screen.getByRole('heading')).toHaveTextContent('Six colors');
    expect(screen.queryByText(/0\//)).toBeNull();
  });

  it('previews the first takeaway and leaves the full summary to the detail view', () => {
    render(<ReelCard reel={{ ...doneReel, extracted_json: { key_takeaway: 'First point\nSecond point' } }} />);
    expect(screen.getByText('First point')).toBeInTheDocument();
    expect(screen.queryByText('Second point')).toBeNull();
  });

  it('labels retryable failures as Failed, never Queued', () => {
    for (const status of ['cookies_expired', 'failed']) {
      const { unmount } = render(<ReelCard reel={{ ...pendingReel, status }} onSelect={() => {}} handleDelete={() => {}} />);
      expect(screen.getByText('Failed')).toBeInTheDocument();
      expect(screen.queryByText('Queued')).toBeNull();
      unmount();
    }
  });

  it('renders a status placeholder for non-done reels', () => {
    render(<ReelCard reel={pendingReel} onSelect={() => {}} handleDelete={() => {}} />);
    expect(screen.getByText('Processing')).toBeInTheDocument();
    expect(screen.getByText('Queued Reel')).toBeInTheDocument();
  });

  it('shows a Related tag only for meaning matches', () => {
    const { rerender } = render(<ReelCard reel={doneReel} onSelect={() => {}} handleDelete={() => {}} />);
    expect(screen.queryByText('Related')).toBeNull();
    rerender(<ReelCard reel={doneReel} related onSelect={() => {}} handleDelete={() => {}} />);
    expect(screen.getByText('Related')).toBeInTheDocument();
  });
});
