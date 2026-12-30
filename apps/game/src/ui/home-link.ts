import { routeHref } from '../shell/router';
import { h } from './dom';

/** The way home from a screen with no other: the header's title is a link too, but nothing about it says so. */
export const homeLink = (): HTMLElement => h('a', { class: 'home-link', href: routeHref({ name: 'kitchen' }) }, 'Back to the kitchen');
