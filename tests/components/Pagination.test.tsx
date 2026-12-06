// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Pagination } from '@/components/Pagination'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

describe('Pagination', () => {
  it('renders nothing while everything fits on one page', () => {
    const { container } = render(<Pagination page={1} pageSize={50} total={20} onPageChange={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the item range and disables Prev on the first page', () => {
    render(<Pagination page={1} pageSize={50} total={134} onPageChange={() => {}} itemLabel="members" />)
    expect(screen.getByText('Showing 1–50 of 134 members')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /prev/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^next →/i })).toBeEnabled()
  })

  it('reports page and page-size changes', async () => {
    const onPageChange = vi.fn()
    const onPageSizeChange = vi.fn()
    render(
      <Pagination page={3} pageSize={50} total={134} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />
    )
    expect(screen.getByRole('button', { name: /^next →/i })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /prev/i }))
    expect(onPageChange).toHaveBeenCalledWith(2)
    await userEvent.selectOptions(screen.getByRole('combobox'), '100')
    expect(onPageSizeChange).toHaveBeenCalledWith(100)
  })
})

// Auto-pagination via useDataTable on a real table.

