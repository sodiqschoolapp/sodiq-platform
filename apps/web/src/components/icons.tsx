import type { ComponentProps, FunctionComponent } from 'react';
import ArrowDownwardSvg from '@material-symbols/svg-500/rounded/arrow_downward-fill.svg?react';
import ArrowUpwardSvg from '@material-symbols/svg-500/rounded/arrow_upward-fill.svg?react';
import AssignmentSvg from '@material-symbols/svg-500/rounded/assignment-fill.svg?react';
import BarChartSvg from '@material-symbols/svg-500/rounded/bar_chart-fill.svg?react';
import CalendarMonthSvg from '@material-symbols/svg-500/rounded/calendar_month-fill.svg?react';
import ChevronLeftSvg from '@material-symbols/svg-500/rounded/chevron_left-fill.svg?react';
import DarkModeSvg from '@material-symbols/svg-500/rounded/dark_mode-fill.svg?react';
import ChatSvg from '@material-symbols/svg-500/rounded/chat-fill.svg?react';
import SendSvg from '@material-symbols/svg-500/rounded/send-fill.svg?react';
import AddCommentSvg from '@material-symbols/svg-500/rounded/add_comment-fill.svg?react';
import ForumSvg from '@material-symbols/svg-500/rounded/forum-fill.svg?react';
import GridViewSvg from '@material-symbols/svg-500/rounded/grid_view-fill.svg?react';
import HistorySvg from '@material-symbols/svg-500/rounded/history-fill.svg?react';
import GroupSvg from '@material-symbols/svg-500/rounded/group-fill.svg?react';
import HomeSvg from '@material-symbols/svg-500/rounded/home-fill.svg?react';
import LightModeSvg from '@material-symbols/svg-500/rounded/light_mode-fill.svg?react';
import LogoutSvg from '@material-symbols/svg-500/rounded/logout-fill.svg?react';
import MenuBookSvg from '@material-symbols/svg-500/rounded/menu_book-fill.svg?react';
import MoreHorizSvg from '@material-symbols/svg-500/rounded/more_horiz-fill.svg?react';
import MoreVertSvg from '@material-symbols/svg-500/rounded/more_vert-fill.svg?react';
import TuneSvg from '@material-symbols/svg-500/rounded/tune-fill.svg?react';
import AddSvg from '@material-symbols/svg-500/rounded/add-fill.svg?react';
import ErrorSvg from '@material-symbols/svg-500/rounded/error-fill.svg?react';
import CheckCircleSvg from '@material-symbols/svg-500/rounded/check_circle-fill.svg?react';
import CheckSvg from '@material-symbols/svg-500/rounded/check-fill.svg?react';
import ChevronRightSvg from '@material-symbols/svg-500/rounded/chevron_right-fill.svg?react';
import CloseSvg from '@material-symbols/svg-500/rounded/close-fill.svg?react';
import VisibilitySvg from '@material-symbols/svg-500/rounded/visibility-fill.svg?react';
import VisibilityOffSvg from '@material-symbols/svg-500/rounded/visibility_off-fill.svg?react';
import ContrastSvg from '@material-symbols/svg-500/rounded/contrast-fill.svg?react';
import EditSvg from '@material-symbols/svg-500/rounded/edit-fill.svg?react';
import DeleteSvg from '@material-symbols/svg-500/rounded/delete-fill.svg?react';
import DownloadSvg from '@material-symbols/svg-500/rounded/download-fill.svg?react';
// "expand_more" of the design system: the package names the same drawing keyboard_arrow_down.
import ExpandMoreSvg from '@material-symbols/svg-500/rounded/keyboard_arrow_down-fill.svg?react';
import FullscreenSvg from '@material-symbols/svg-500/rounded/fullscreen-fill.svg?react';
import FullscreenExitSvg from '@material-symbols/svg-500/rounded/fullscreen_exit-fill.svg?react';
import FeedbackSvg from '@material-symbols/svg-500/rounded/feedback-fill.svg?react';
import InfoSvg from '@material-symbols/svg-500/rounded/info-fill.svg?react';
import LanguageSvg from '@material-symbols/svg-500/rounded/language-fill.svg?react';
import LockSvg from '@material-symbols/svg-500/rounded/lock-fill.svg?react';
import PrintSvg from '@material-symbols/svg-500/rounded/print-fill.svg?react';
import ProgressActivitySvg from '@material-symbols/svg-500/rounded/progress_activity-fill.svg?react';
import NotificationsSvg from '@material-symbols/svg-500/rounded/notifications-fill.svg?react';
import RadioButtonUncheckedSvg from '@material-symbols/svg-500/rounded/radio_button_unchecked-fill.svg?react';
import SearchSvg from '@material-symbols/svg-500/rounded/search-fill.svg?react';
import UnfoldMoreSvg from '@material-symbols/svg-500/rounded/unfold_more-fill.svg?react';
import ViewColumnSvg from '@material-symbols/svg-500/rounded/view_column-fill.svg?react';
import WarningSvg from '@material-symbols/svg-500/rounded/warning-fill.svg?react';
import ContentCopySvg from '@material-symbols/svg-500/rounded/content_copy-fill.svg?react';
import UndoSvg from '@material-symbols/svg-500/rounded/undo-fill.svg?react';
import AccountCircleSvg from '@material-symbols/svg-500/rounded/account_circle-fill.svg?react';
import AttachFileSvg from '@material-symbols/svg-500/rounded/attach_file-fill.svg?react';
import MicSvg from '@material-symbols/svg-500/rounded/mic-fill.svg?react';
import StopSvg from '@material-symbols/svg-500/rounded/stop-fill.svg?react';
import CampaignSvg from '@material-symbols/svg-500/rounded/campaign-fill.svg?react';
import EventSvg from '@material-symbols/svg-500/rounded/event-fill.svg?react';
import GradingSvg from '@material-symbols/svg-500/rounded/grading-fill.svg?react';
import FactCheckSvg from '@material-symbols/svg-500/rounded/fact_check-fill.svg?react';
import LeaderboardSvg from '@material-symbols/svg-500/rounded/leaderboard-fill.svg?react';
import ScheduleSvg from '@material-symbols/svg-500/rounded/schedule-fill.svg?react';
// The icons of the pages that a link to another page leads to (owner, 27 November 2026; page-links.tsx).
import EventBusySvg from '@material-symbols/svg-500/rounded/event_busy-fill.svg?react';
import LockOpenSvg from '@material-symbols/svg-500/rounded/lock_open-fill.svg?react';
import DoNotDisturbOnSvg from '@material-symbols/svg-500/rounded/do_not_disturb_on-fill.svg?react';
import RuleSvg from '@material-symbols/svg-500/rounded/rule-fill.svg?react';
import LinkOffSvg from '@material-symbols/svg-500/rounded/link_off-fill.svg?react';
import ManageSearchSvg from '@material-symbols/svg-500/rounded/manage_search-fill.svg?react';
import DateRangeSvg from '@material-symbols/svg-500/rounded/date_range-fill.svg?react';
import LibraryBooksSvg from '@material-symbols/svg-500/rounded/library_books-fill.svg?react';
import LayersSvg from '@material-symbols/svg-500/rounded/layers-fill.svg?react';
import GroupWorkSvg from '@material-symbols/svg-500/rounded/group_work-fill.svg?react';
import MoveGroupSvg from '@material-symbols/svg-500/rounded/move_group-fill.svg?react';
import WorkSvg from '@material-symbols/svg-500/rounded/work-fill.svg?react';
import ConstructionSvg from '@material-symbols/svg-500/rounded/construction-fill.svg?react';
import EditCalendarSvg from '@material-symbols/svg-500/rounded/edit_calendar-fill.svg?react';
import QuizSvg from '@material-symbols/svg-500/rounded/quiz-fill.svg?react';
import PersonOffSvg from '@material-symbols/svg-500/rounded/person_off-fill.svg?react';
import NoMeetingRoomSvg from '@material-symbols/svg-500/rounded/no_meeting_room-fill.svg?react';
import ApartmentSvg from '@material-symbols/svg-500/rounded/apartment-fill.svg?react';
import StoreSvg from '@material-symbols/svg-500/rounded/store-fill.svg?react';
import LocationCitySvg from '@material-symbols/svg-500/rounded/location_city-fill.svg?react';
import MeetingRoomSvg from '@material-symbols/svg-500/rounded/meeting_room-fill.svg?react';
import AccountTreeSvg from '@material-symbols/svg-500/rounded/account_tree-fill.svg?react';
import CategorySvg from '@material-symbols/svg-500/rounded/category-fill.svg?react';
import ViewTimelineSvg from '@material-symbols/svg-500/rounded/view_timeline-fill.svg?react';
import EventRepeatSvg from '@material-symbols/svg-500/rounded/event_repeat-fill.svg?react';
import DirectionsWalkSvg from '@material-symbols/svg-500/rounded/directions_walk-fill.svg?react';
import SmartToySvg from '@material-symbols/svg-500/rounded/smart_toy-fill.svg?react';
import SubscriptionsSvg from '@material-symbols/svg-500/rounded/subscriptions-fill.svg?react';
import UploadFileSvg from '@material-symbols/svg-500/rounded/upload_file-fill.svg?react';
import AutoStoriesSvg from '@material-symbols/svg-500/rounded/auto_stories-fill.svg?react';
import KeySvg from '@material-symbols/svg-500/rounded/key-fill.svg?react';
import MonitorHeartSvg from '@material-symbols/svg-500/rounded/monitor_heart-fill.svg?react';
import SchoolSvg from '@material-symbols/svg-500/rounded/school-fill.svg?react';
import FamilyRestroomSvg from '@material-symbols/svg-500/rounded/family_restroom-fill.svg?react';
import PersonSearchSvg from '@material-symbols/svg-500/rounded/person_search-fill.svg?react';
import SupervisorAccountSvg from '@material-symbols/svg-500/rounded/supervisor_account-fill.svg?react';
import EventAvailableSvg from '@material-symbols/svg-500/rounded/event_available-fill.svg?react';
import TableChartSvg from '@material-symbols/svg-500/rounded/table_chart-fill.svg?react';
import QueryStatsSvg from '@material-symbols/svg-500/rounded/query_stats-fill.svg?react';
import DescriptionSvg from '@material-symbols/svg-500/rounded/description-fill.svg?react';
import DevicesSvg from '@material-symbols/svg-500/rounded/devices-fill.svg?react';
import PhoneDisabledSvg from '@material-symbols/svg-500/rounded/phone_disabled-fill.svg?react';

/** What an icon takes: the props of an `svg` without children. */
export type IconProps = Omit<ComponentProps<'svg'>, 'children'>;

/**
 * docs/design-system.md, Icons: Material Symbols Rounded, filled, weight 500,
 * one set only, drawn from SVG and never from a font ligature. Every icon of
 * the app is one of the components below; no other file imports an icon file
 * (tooling/design-parts.test.ts). Drawn in the colour of the text around it, 20
 * px unless the part around it or a `size-*` class says otherwise. An icon
 * without an `aria-label` is decoration, hidden from screen readers; with one
 * it is an image with that name.
 */
function icon(Svg: FunctionComponent<ComponentProps<'svg'>>) {
  return function Icon(props: IconProps) {
    const named = props['aria-label'] !== undefined;
    return (
      <Svg
        data-icon=""
        fill="currentColor"
        focusable="false"
        {...(named ? { role: 'img' } : { 'aria-hidden': true })}
        {...props}
      />
    );
  };
}

export const ArrowDownwardIcon = icon(ArrowDownwardSvg);
export const ArrowUpwardIcon = icon(ArrowUpwardSvg);
export const AssignmentIcon = icon(AssignmentSvg);
export const BarChartIcon = icon(BarChartSvg);
export const CalendarMonthIcon = icon(CalendarMonthSvg);
export const ChevronLeftIcon = icon(ChevronLeftSvg);
export const DarkModeIcon = icon(DarkModeSvg);
export const ForumIcon = icon(ForumSvg);
// Task 11.12: the assistant's button, its Send and its new conversation.
export const ChatIcon = icon(ChatSvg);
export const SendIcon = icon(SendSvg);
export const AddCommentIcon = icon(AddCommentSvg);
export const GridViewIcon = icon(GridViewSvg);
export const GroupIcon = icon(GroupSvg);
export const HistoryIcon = icon(HistorySvg);
export const HomeIcon = icon(HomeSvg);
export const LightModeIcon = icon(LightModeSvg);
export const LogoutIcon = icon(LogoutSvg);
export const MenuBookIcon = icon(MenuBookSvg);
export const MoreHorizIcon = icon(MoreHorizSvg);
// Task 11.56: the ⋮ menu of a student's row in the journal (owner, 7 December 2026).
export const MoreVertIcon = icon(MoreVertSvg);
export const TuneIcon = icon(TuneSvg);
export const AddIcon = icon(AddSvg);
export const ErrorIcon = icon(ErrorSvg);
export const CheckCircleIcon = icon(CheckCircleSvg);
export const CheckIcon = icon(CheckSvg);
export const ChevronRightIcon = icon(ChevronRightSvg);
export const CloseIcon = icon(CloseSvg);
export const VisibilityIcon = icon(VisibilitySvg);
export const VisibilityOffIcon = icon(VisibilityOffSvg);
export const ContrastIcon = icon(ContrastSvg);
export const DownloadIcon = icon(DownloadSvg);
export const EditIcon = icon(EditSvg);
export const DeleteIcon = icon(DeleteSvg);
export const ExpandMoreIcon = icon(ExpandMoreSvg);
export const FeedbackIcon = icon(FeedbackSvg);
export const FullscreenIcon = icon(FullscreenSvg);
export const FullscreenExitIcon = icon(FullscreenExitSvg);
export const InfoIcon = icon(InfoSvg);
export const LanguageIcon = icon(LanguageSvg);
export const LockIcon = icon(LockSvg);
export const NotificationsIcon = icon(NotificationsSvg);
export const PrintIcon = icon(PrintSvg);
/** A pending button's sign that it waits (docs/design-system.md, Buttons, Pending). */
export const ProgressActivityIcon = icon(ProgressActivitySvg);
export const RadioButtonUncheckedIcon = icon(RadioButtonUncheckedSvg);
export const SearchIcon = icon(SearchSvg);
export const UnfoldMoreIcon = icon(UnfoldMoreSvg);
export const ViewColumnIcon = icon(ViewColumnSvg);
export const WarningIcon = icon(WarningSvg);
export const ContentCopyIcon = icon(ContentCopySvg);
export const UndoIcon = icon(UndoSvg);
export const AccountCircleIcon = icon(AccountCircleSvg);
export const AttachFileIcon = icon(AttachFileSvg);
export const MicIcon = icon(MicSvg);
export const StopIcon = icon(StopSvg);
export const CampaignIcon = icon(CampaignSvg);
export const EventIcon = icon(EventSvg);
export const FactCheckIcon = icon(FactCheckSvg);
export const GradingIcon = icon(GradingSvg);
export const LeaderboardIcon = icon(LeaderboardSvg);
export const ScheduleIcon = icon(ScheduleSvg);
// The icons of the pages that a link to another page leads to (owner, 27 November 2026; page-links.tsx).
export const EventBusyIcon = icon(EventBusySvg);
export const LockOpenIcon = icon(LockOpenSvg);
export const DoNotDisturbOnIcon = icon(DoNotDisturbOnSvg);
export const RuleIcon = icon(RuleSvg);
export const LinkOffIcon = icon(LinkOffSvg);
export const ManageSearchIcon = icon(ManageSearchSvg);
export const DateRangeIcon = icon(DateRangeSvg);
export const LibraryBooksIcon = icon(LibraryBooksSvg);
export const LayersIcon = icon(LayersSvg);
export const GroupWorkIcon = icon(GroupWorkSvg);
export const MoveGroupIcon = icon(MoveGroupSvg);
export const WorkIcon = icon(WorkSvg);
export const ConstructionIcon = icon(ConstructionSvg);
export const EditCalendarIcon = icon(EditCalendarSvg);
export const QuizIcon = icon(QuizSvg);
export const PersonOffIcon = icon(PersonOffSvg);
export const NoMeetingRoomIcon = icon(NoMeetingRoomSvg);
export const ApartmentIcon = icon(ApartmentSvg);
export const StoreIcon = icon(StoreSvg);
export const LocationCityIcon = icon(LocationCitySvg);
export const MeetingRoomIcon = icon(MeetingRoomSvg);
export const AccountTreeIcon = icon(AccountTreeSvg);
export const CategoryIcon = icon(CategorySvg);
export const ViewTimelineIcon = icon(ViewTimelineSvg);
export const EventRepeatIcon = icon(EventRepeatSvg);
export const DirectionsWalkIcon = icon(DirectionsWalkSvg);
export const SmartToyIcon = icon(SmartToySvg);
export const SubscriptionsIcon = icon(SubscriptionsSvg);
export const UploadFileIcon = icon(UploadFileSvg);
export const AutoStoriesIcon = icon(AutoStoriesSvg);
export const KeyIcon = icon(KeySvg);
export const MonitorHeartIcon = icon(MonitorHeartSvg);
export const SchoolIcon = icon(SchoolSvg);
export const FamilyRestroomIcon = icon(FamilyRestroomSvg);
export const PersonSearchIcon = icon(PersonSearchSvg);
export const SupervisorAccountIcon = icon(SupervisorAccountSvg);
export const EventAvailableIcon = icon(EventAvailableSvg);
export const TableChartIcon = icon(TableChartSvg);
export const QueryStatsIcon = icon(QueryStatsSvg);
export const DescriptionIcon = icon(DescriptionSvg);
// The theme "as the device" in "More" (the owner, 7 December 2026).
export const DevicesIcon = icon(DevicesSvg);
export const PhoneDisabledIcon = icon(PhoneDisabledSvg);
