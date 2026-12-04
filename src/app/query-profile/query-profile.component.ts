import { CoreComponent, QueryParams, QanError } from '../core/core.component';
import { Component } from '@angular/core';
import { InstanceService, Instance } from '../core/instance.service';
import { QueryProfileService, QanMessage } from './query-profile.service';
import { Router, ActivatedRoute, RouterLink, RouterLinkActive, RouterModule } from '@angular/router';
import moment from 'moment';
import { MomentFormatPipe } from '../shared/moment-format.pipe';
import { NgFor, NgIf } from '@angular/common';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { HumanizePipe } from '../shared/humanize.pipe';
import { LoadSparklinesDirective } from '../shared/load-sparklines.directive';
import { FormsModule } from '@angular/forms';
import { LatencyChartDirective } from '../shared/latency-chart.directive';

const queryProfileError = 'No data. Please check ssm-client and database configurations on selected instance.';

@Component({
    selector: 'app-profile',
    templateUrl: 'query-profile.component.html',
    styleUrls: ['./query-profile.component.scss'],
    imports: [NgbModule, NgIf, NgFor, HumanizePipe, FormsModule, LoadSparklinesDirective, RouterModule, RouterLink, RouterLinkActive, LatencyChartDirective]
})
export class QueryProfileComponent extends CoreComponent {

    public queryProfile: Array<{}>;
    public profileTotal;
    public offset: number;
    public totalAmountOfQueries: number;
    public leftInDbQueries: number;
    public searchValue: string;
    public fromDate: string;
    public toDate: string;
    public isLoading: boolean;
    public isQuerySwitching: boolean;
    public noQueryError: string;
    public isFirstSeen: boolean;
    public isFirsSeenChecked = false;
    public isSearchQuery = false;
    public qanMessages: QanMessage[];
    public sortQueriesBy: string = '';

    constructor(
      protected route: ActivatedRoute,
      protected router: Router,
      protected instanceService: InstanceService,
      protected queryProfileService: QueryProfileService
    ) {
        super(route, router, instanceService);
    }

    onChangeParams(params) {
        // checks changing tz
        const momentFormatPipe = new MomentFormatPipe();
        this.fromDate = momentFormatPipe.transform(this.from, 'llll');
        this.toDate = momentFormatPipe.transform(this.to, 'llll');
        // only if host, from and to are diffrent from prev router - load queries.
        if (!this.previousQueryParams ||
            this.previousQueryParams['var-host'] !== this.queryParams['var-host'] ||
            this.previousQueryParams['var-type'] !== this.queryParams['var-type'] ||
            this.previousQueryParams.from !== this.queryParams.from ||
            this.previousQueryParams.to !== this.queryParams.to ||
            this.previousQueryParams.search !== this.queryParams.search ||
            this.previousQueryParams.first_seen !== this.queryParams.first_seen ||
            this.previousQueryParams.tz !== this.queryParams.tz ||
            this.previousQueryParams.sort_by !== this.queryParams.sort_by) {
            if (this.dbServers.length === 1 && this.dbServer)
                this.getQanMessages();
            this.loadQueries();
        }
    }

    checkFirstSeen(currentQuery) {
      this.isFirstSeen = moment.utc(currentQuery['FirstSeen']).valueOf() > moment.utc(this.fromUTCDate).valueOf();
      return this.isFirstSeen;
    }

    getHosts(i: number): Array<Instance> {
        if (!this.queryProfile || !Array.isArray(this.queryProfile) || !this.queryProfile[i] || !this.queryProfile[i].hasOwnProperty('InstanceIDs') || !this.queryProfile[i]['InstanceIDs']) { return []; }
        return this.dbServers.filter(s => this.queryProfile[i]['InstanceIDs'].includes(s.Id));
    }

    public async loadQueries(sortKey: string = null) {
        this.isQuerySwitching = true;

        // clear after error
        this.noQueryError = '';
        this.totalAmountOfQueries = this.leftInDbQueries = 0;
        this.queryProfile = [];
        this.searchValue = this.queryParams.search === 'null' ? '' : this.queryParams.search;
        const search = this.queryParams.search === 'null' && this.searchValue !== 'NULL' ? '' : this.queryParams.search;
        const firstSeen = this.queryParams.first_seen;
        this.sortQueriesBy = sortKey || this.queryParams.sort_by || '';
        this.offset = 0;
        try {
            const data = await this.queryProfileService
                .getQueryProfile(this.dbServers.map(s => s.UUID), this.fromUTCDate, this.toUTCDate, this.offset, search, firstSeen, this.sortQueriesBy);
            if (data.hasOwnProperty('Error') && data['Error'] !== '') {
                throw new QanError('Queries are not available.');
            }
            this.totalAmountOfQueries = data['TotalQueries'];
            if (this.totalAmountOfQueries > 0) {
                this.queryProfile = data['Query'];
                this.leftInDbQueries = this.totalAmountOfQueries - (this.queryProfile.length - 1);
                this.profileTotal = this.queryProfile[0];
            }
        } catch (err) {
            console.error(err);
            this.noQueryError = err.name === QanError.errType ? err.message : queryProfileError;
        } finally {
            this.isQuerySwitching = false;
        }
    }

    public async loadMoreQueries() {
        this.isLoading = true;
        this.offset = this.offset + 10;
        const search =
          this.queryParams.search === 'null' &&
          this.searchValue !== 'NULL' && this.searchValue !== 'null' ? '' : this.queryParams.search;
        const firstSeen = this.queryParams.first_seen;
        const data = await this.queryProfileService
            .getQueryProfile(this.dbServers.map(s => s.UUID), this.fromUTCDate, this.toUTCDate, this.offset, search, firstSeen, this.sortQueriesBy);

        const _ = data['Query'].shift();
        for (const q of data['Query']) {
            this.queryProfile.push(q);
        }
        this.leftInDbQueries = this.totalAmountOfQueries - (this.queryProfile.length - 1);
        this.isLoading = false;
    }

    public async getQanMessages() {
        this.qanMessages = [];
        try {
            this.qanMessages = await this.queryProfileService.getQanMessages(this.dbServer.Agent?.UUID, this.dbServer.UUID)
        } catch (err) {
            // ignore error
        }
    }

    composeQueryParamsForGrid(queryID: string | null): QueryParams {
        const queryParams: QueryParams = Object.assign({}, this.queryParams);
        queryParams.queryID = queryID || 'TOTAL';
        return queryParams;
    }

    search($event: any) {
        this.isSearchQuery = true;
        const params: QueryParams = Object.assign({}, this.queryParams);
        if (!!this.searchValue) {
            params.search = this.searchValue === 'null' ? 'NULL' : this.searchValue;
        } else {
            delete params.search;
        }
        delete params.queryID;
        this.router.navigate(['profile'], { queryParams: params });
    }

    getFirstSeen(isFirsSeenChecked = false) {
      this.isQuerySwitching = true;
      this.isFirsSeenChecked = isFirsSeenChecked;
      const params: QueryParams = Object.assign({}, this.queryParams);
      if (isFirsSeenChecked) {
        params.first_seen = this.isFirsSeenChecked;
      } else {
        delete params.first_seen;
      }
      delete params.queryID;
      this.router.navigate(['profile'], { queryParams: params });
      this.isQuerySwitching = false;
    }
}
