// packages/lama.ui/src/components/chat/AutocompletePopup.tsx
import React, {useEffect, useRef} from 'react';
import type {AutocompleteItem} from '@refinio/chat.core/types/Autocomplete.js';
import './AutocompletePopup.css';

export interface AutocompletePopupProps {
    items: AutocompleteItem[];
    selectedIndex: number;
    onSelect: (index: number) => void;
    onHover: (index: number) => void;
    visible: boolean;
    /** Max items to show before scrolling */
    maxVisible?: number;
}

export const AutocompletePopup: React.FC<AutocompletePopupProps> = ({
    items,
    selectedIndex,
    onSelect,
    onHover,
    visible,
    maxVisible: _maxVisible = 8
}) => {
    const listRef = useRef<HTMLDivElement>(null);
    const selectedRef = useRef<HTMLDivElement>(null);

    // Scroll selected item into view
    useEffect(() => {
        if (selectedRef.current && listRef.current) {
            selectedRef.current.scrollIntoView({
                block: 'nearest',
                behavior: 'smooth'
            });
        }
    }, [selectedIndex]);

    if (!visible || items.length === 0) {
        return null;
    }

    // Group items by category
    const grouped = new Map<string, AutocompleteItem[]>();
    for (const item of items) {
        const category = item.category ?? '';
        const list = grouped.get(category) ?? [];
        list.push(item);
        grouped.set(category, list);
    }

    let globalIndex = 0;

    return (
        <div className="autocomplete-popup" ref={listRef}>
            {Array.from(grouped.entries()).map(([category, categoryItems]) => (
                <div key={category} className="autocomplete-category">
                    {category && (
                        <div className="autocomplete-category-label">{category}</div>
                    )}
                    {categoryItems.map(item => {
                        const index = globalIndex++;
                        const isSelected = index === selectedIndex;
                        return (
                            <div
                                key={item.id}
                                ref={isSelected ? selectedRef : undefined}
                                className={`autocomplete-item ${isSelected ? 'selected' : ''}`}
                                onMouseDown={e => {
                                    e.preventDefault(); // Don't blur input
                                    onSelect(index);
                                }}
                                onMouseEnter={() => onHover(index)}
                            >
                                {item.icon && (
                                    <span
                                        className="autocomplete-item-icon"
                                        dangerouslySetInnerHTML={
                                            item.icon.startsWith('<')
                                                ? {__html: item.icon}
                                                : undefined
                                        }
                                    >
                                        {!item.icon.startsWith('<') && (
                                            <img
                                                src={item.icon}
                                                alt=""
                                                className="autocomplete-icon-img"
                                            />
                                        )}
                                    </span>
                                )}
                                <span className="autocomplete-item-label">
                                    {item.label}
                                </span>
                                {item.description && (
                                    <span className="autocomplete-item-description">
                                        {item.description}
                                    </span>
                                )}
                                <span className="autocomplete-item-shortcode">
                                    {item.shortcode}
                                </span>
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
};
