import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ImageLightbox } from './ImageLightbox';

const images = ['https://example.com/1.png', 'https://example.com/2.png'];

function Harness() {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);

  if (!open) return <p>closed</p>;

  return (
    <ImageLightbox
      images={images}
      index={index}
      title="测试资源"
      onIndexChange={setIndex}
      onClose={() => setOpen(false)}
    />
  );
}

describe('ImageLightbox', () => {
  afterEach(() => cleanup());

  it('navigates with buttons and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '测试资源 预览图 1' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '下一张' }));
    expect(screen.getByRole('img', { name: '测试资源 预览图 2' })).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '上一张' }));
    expect(screen.getByRole('img', { name: '测试资源 预览图 1' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('closed')).toBeInTheDocument();
  });

  it('closes when clicking the backdrop but not the image', () => {
    render(<Harness />);
    const stage = document.querySelector('.image-lightbox__stage')!;
    const image = screen.getByRole('img', { name: '测试资源 预览图 1' });

    fireEvent.click(image);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(stage);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('closed')).toBeInTheDocument();
  });

  it('supports horizontal swipe to switch images', () => {
    render(<Harness />);
    const stage = document.querySelector('.image-lightbox__stage')!;

    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 220, clientY: 100 });
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 102 });
    fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 102 });
    expect(screen.getByRole('img', { name: '测试资源 预览图 2' })).toBeInTheDocument();

    fireEvent.pointerDown(stage, { pointerId: 2, pointerType: 'touch', button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(stage, { pointerId: 2, pointerType: 'touch', clientX: 210, clientY: 101 });
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 210, clientY: 101 });
    expect(screen.getByRole('img', { name: '测试资源 预览图 1' })).toBeInTheDocument();
  });
});
