import { useState } from 'react';
import {
	ChevronLeft,
	ChevronRight,
	ChevronsLeft,
	ChevronsRight,
} from 'lucide-react';

function getPageItems(page, pageCount) {
	if (pageCount <= 9) return Array.from({ length: pageCount }, (_, index) => index + 1);

	const visiblePages = [...new Set([
		1,
		2,
		3,
		page - 1,
		page,
		page + 1,
		pageCount - 2,
		pageCount - 1,
		pageCount,
	])]
		.filter((visiblePage) => visiblePage >= 1 && visiblePage <= pageCount)
		.sort((firstPage, secondPage) => firstPage - secondPage);
	const items = [];

	visiblePages.forEach((visiblePage, index) => {
		if (index > 0 && visiblePage - visiblePages[index - 1] > 1) {
			items.push(`ellipsis-${visiblePages[index - 1]}-${visiblePage}`);
		}
		items.push(visiblePage);
	});

	return items;
}

export default function Pagination({ page, pageCount, onPageChange, label, className = '' }) {
	const [jumpPage, setJumpPage] = useState('');
	if (pageCount <= 1) return null;

	const displayedPage = Math.min(Math.max(page, 1), pageCount);
	const items = getPageItems(displayedPage, pageCount);

	const changePage = (nextPage) => {
		if (nextPage >= 1 && nextPage <= pageCount && nextPage !== displayedPage) {
			onPageChange(nextPage);
		}
	};

	const jumpToPage = (event) => {
		event.preventDefault();
		const targetPage = Number(jumpPage);
		if (Number.isInteger(targetPage) && targetPage >= 1 && targetPage <= pageCount) {
			changePage(targetPage);
			setJumpPage('');
		}
	};

	return (
		<nav aria-label={label} className={`pagination-controls ${className}`}>
			<button
				aria-label="First page"
				className="pagination-control-button"
				disabled={displayedPage === 1}
				onClick={() => changePage(1)}
				title="First page"
				type="button"
			><ChevronsLeft aria-hidden="true" size={15} /></button>
			<button
				aria-label="Previous page"
				className="pagination-control-button"
				disabled={displayedPage === 1}
				onClick={() => changePage(displayedPage - 1)}
				title="Previous page"
				type="button"
			><ChevronLeft aria-hidden="true" size={15} /></button>
			<span className="pagination-page-list">
				{items.map((item) => (typeof item === 'number' ? (
					<button
						aria-current={displayedPage === item ? 'page' : undefined}
						aria-label={`Page ${item}`}
						className={`pagination-page-button ${displayedPage === item ? 'is-current' : ''}`}
						key={item}
						onClick={() => changePage(item)}
						type="button"
					>{item}</button>
				) : <span aria-hidden="true" className="pagination-ellipsis" key={item}>…</span>))}
			</span>
			<button
				aria-label="Next page"
				className="pagination-control-button"
				disabled={displayedPage === pageCount}
				onClick={() => changePage(displayedPage + 1)}
				title="Next page"
				type="button"
			><ChevronRight aria-hidden="true" size={15} /></button>
			<button
				aria-label="Last page"
				className="pagination-control-button"
				disabled={displayedPage === pageCount}
				onClick={() => changePage(pageCount)}
				title="Last page"
				type="button"
			><ChevronsRight aria-hidden="true" size={15} /></button>
			{pageCount > 10 && (
				<form className="pagination-jump" onSubmit={jumpToPage}>
					<label htmlFor={`${label.replace(/\s+/g, '-').toLowerCase()}-jump`}>Go to page:</label>
					<input
						aria-label={`Go to page in ${label}`}
						id={`${label.replace(/\s+/g, '-').toLowerCase()}-jump`}
						max={pageCount}
						min="1"
						onChange={(event) => setJumpPage(event.target.value)}
						required
						type="number"
						value={jumpPage}
					/>
					<button className="pagination-control-button" type="submit">Go</button>
				</form>
			)}
		</nav>
	);
}
