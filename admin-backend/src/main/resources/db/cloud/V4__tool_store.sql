alter table activation_code add column product_type varchar(16) not null default 'GAME';

create table tool_listing (
    tool_code varchar(64) primary key,
    published_version varchar(32) not null,
    access_mode varchar(16) not null,
    active boolean not null
);

create table tool_entitlement (
    user_id bigint not null,
    tool_code varchar(64) not null,
    granted_at timestamp not null,
    primary key (user_id, tool_code),
    constraint fk_tool_entitlement_user foreign key (user_id) references app_user(id),
    constraint fk_tool_entitlement_listing foreign key (tool_code) references tool_listing(tool_code)
);
