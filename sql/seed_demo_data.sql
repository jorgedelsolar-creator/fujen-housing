select set_config('app.sys','1',false);

do $$
declare u record;
begin
for u in select * from (values
 ('a0000000-0000-4000-8000-000000000001'::uuid,'admin@fujenhousing.demo','Housing Office Admin','admin','+886 2 2905 2000','Taiwan'),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'landlord@fujenhousing.demo','Lin Mei-Hua','landlord','+886 912 345 678','Taiwan'),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'landlord2@fujenhousing.demo','David Chen','landlord','+886 933 222 111','Taiwan'),
 ('a0000000-0000-4000-8000-000000000004'::uuid,'student@fujenhousing.demo','Ana García','student','+886 970 111 222','Spain'),
 ('a0000000-0000-4000-8000-000000000005'::uuid,'student2@fujenhousing.demo','Lukas Weber','student','+886 970 333 444','Germany')
) as t(id,email,name,role,phone,nat) loop
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
     confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000',u.id,'authenticated','authenticated',u.email,extensions.crypt('FuJen2026!',extensions.gen_salt('bf')),now(),
     '{"provider":"email","providers":["email"]}',jsonb_build_object('full_name',u.name,'role',case when u.role='admin' then 'student' else u.role end),now()-interval '30 days',now(),
     '','','','','','','','');
  insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
  values (gen_random_uuid(),u.id::text,u.id,jsonb_build_object('sub',u.id::text,'email',u.email,'email_verified',true),'email',now(),now(),now());
  update public.profiles set role=u.role, phone=u.phone, nationality=u.nat, created_at=now()-interval '30 days',
     landlord_verified = (u.email='landlord@fujenhousing.demo') where id=u.id;
end loop;
end $$;
update public.profiles set university_dept='imMBA – International MBA', bio='Exchange student from Madrid, looking for a quiet room near campus.' where email='student@fujenhousing.demo';
update public.profiles set university_dept='Department of Information Science' where email='student2@fujenhousing.demo';
update public.profiles set bio='I have rented rooms to Fu Jen students for 12 years. English and 中文 spoken.' where email='landlord@fujenhousing.demo';

-- photo helper
create or replace function pg_temp.ph(variadic ids text[]) returns text[] language sql as $$
  select array_agg('https://images.unsplash.com/'||i||'?w=1200&q=70&auto=format&fit=crop') from unnest(ids) i $$;

insert into public.listings(landlord_id,landlord_name,landlord_verified,title,description,type,price,deposit,utilities_included,district,address,distance_m,lat,lng,bedrooms,bathrooms,size_ping,furnished,english_friendly,gender_pref,amenities,available_from,min_lease_months,photos,status,admin_note,views,reviewed_by,created_at)
select l.*, 'a0000000-0000-4000-8000-000000000001'::uuid, now() - (random()*20||' days')::interval from (values
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Sunny private room, 5 min walk to Fu Jen Gate','Bright private room on the 4th floor of a quiet residential building on Zhongzheng Rd. Shared kitchen and living room with two other Fu Jen students. Elevator, 24h security and a supermarket downstairs.','room',8500,17000,true,'Xinzhuang','No. 510 Zhongzheng Rd, Xinzhuang',400,25.0376,121.4341,1,1,5.0,true,true,'any',array['Wi-Fi','Air conditioning','Washing machine','Elevator','Desk','Shared kitchen'],current_date,6,pg_temp.ph('photo-1522708323590-d24dbb6b0267','photo-1505691938895-1758d7feb511','photo-1484154218962-a197022b5858'),'approved',null,124),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Modern studio with balcony near MRT Fu Jen University','Fully furnished studio with its own bathroom, kitchenette and a small balcony. 3 minutes from MRT Fu Jen University Station (Exit 1). Perfect for one international student or a couple.','studio',13500,27000,false,'Xinzhuang','Lane 62, Minan W Rd, Xinzhuang',650,25.0331,121.4357,1,1,8.0,true,true,'any',array['Wi-Fi','Air conditioning','Private bathroom','Kitchenette','Balcony','Elevator','Fridge'],current_date+7,6,pg_temp.ph('photo-1502672260266-1c1ef2d93688','photo-1560448204-e02f11c3d0e2','photo-1493809842364-78817add7ffb'),'approved',null,212),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Female-only room in student apartment','Cosy room in a 3-bedroom apartment shared with two female Fu Jen students. Common area with sofa and TV, fully equipped kitchen. Landlady lives on the first floor and helps with anything you need.','shared',7200,14400,true,'Xinzhuang','No. 88 Guanghua Rd, Xinzhuang',900,25.0398,121.4302,1,1,4.0,true,true,'female',array['Wi-Fi','Air conditioning','Washing machine','Shared kitchen','Security system'],current_date,5,pg_temp.ph('photo-1513694203232-719a280e022f','photo-1586023492125-27b2c045efd7','photo-1556020685-ae41abfc9365'),'approved',null,98),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'2-bedroom apartment for friends, Taishan','Spacious 2-bedroom, 1-bathroom apartment ideal for two friends. Living room, full kitchen, washing machine and parking for scooters. Bus 299 goes straight to campus in 10 minutes.','apartment',19800,39600,false,'Taishan','No. 21 Mingzhi Rd Sec 2, Taishan',2200,25.0449,121.4247,2,1,18.0,true,false,'any',array['Wi-Fi','Air conditioning','Washing machine','Full kitchen','Scooter parking','Fridge'],current_date+14,12,pg_temp.ph('photo-1600585154340-be6161a56a0c','photo-1554995207-c18c203602cb','photo-1484154218962-a197022b5858'),'approved',null,76),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'Budget room close to the night market','Simple and affordable room, 8 minutes on foot to campus and 2 minutes from Xinzhuang Night Market. Shared bathroom with one other tenant. Great value for students on a tight budget.','room',6000,12000,true,'Xinzhuang','No. 135 Fuying Rd, Xinzhuang',700,25.0345,121.4281,1,1,3.5,true,false,'male',array['Wi-Fi','Air conditioning','Desk'],current_date,3,pg_temp.ph('photo-1540518614846-7eded433c457','photo-1505691938895-1758d7feb511'),'approved',null,153),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Quiet studio overlooking the park','Calm studio on a high floor with an open view over the riverside park. Private bathroom, induction cooker and a large study desk. Ideal for graduate students.','studio',12000,24000,true,'Xinzhuang','No. 26 Xintai Rd, Xinzhuang',1300,25.0402,121.4392,1,1,7.0,true,true,'any',array['Wi-Fi','Air conditioning','Private bathroom','Kitchenette','Elevator','Desk','Gym'],current_date+3,6,pg_temp.ph('photo-1536376072261-38c75010e6c9','photo-1595526114035-0d45ed16cfbf','photo-1493809842364-78817add7ffb'),'approved',null,187),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'Shared flat for international students (3 rooms)','Friendly international flat with students from France, Japan and Vietnam. One room free. Weekly cleaning of common areas is included in the rent.','shared',6800,13600,true,'Xinzhuang','No. 12 Lane 9, Zhonghua Rd, Xinzhuang',1100,25.0318,121.4298,1,2,4.5,true,true,'any',array['Wi-Fi','Air conditioning','Washing machine','Shared kitchen','Cleaning service'],current_date,4,pg_temp.ph('photo-1556020685-ae41abfc9365','photo-1586023492125-27b2c045efd7','photo-1513694203232-719a280e022f'),'approved',null,64),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Large apartment with 3 bedrooms, Sanchong','Bright family-size apartment, 2 MRT stops from Fu Jen. Three bedrooms, two bathrooms and a big living room. Rent can be split between three students.','apartment',27000,54000,false,'Sanchong','No. 77 Zhongxin Rd, Sanchong',4800,25.0612,121.4875,3,2,28.0,true,true,'any',array['Wi-Fi','Air conditioning','Washing machine','Full kitchen','Elevator','Balcony'],current_date+21,12,pg_temp.ph('photo-1560185007-cde436f6a4d0','photo-1502005229762-cf1b2da7c5d6','photo-1600585154340-be6161a56a0c'),'approved',null,41),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'Renovated room with private bathroom','Newly renovated room with private bathroom and large window. Building has a rooftop terrace and laundry room. 6 minutes by bike to Fu Jen.','room',9800,19600,false,'Xinzhuang','No. 200 Zhongzheng Rd, Xinzhuang',1500,25.0371,121.4410,1,1,5.5,true,false,'any',array['Wi-Fi','Air conditioning','Private bathroom','Rooftop','Laundry room'],current_date+10,6,pg_temp.ph('photo-1631049307264-da0ec9d70304','photo-1598928506311-c55ded91a20c'),'approved',null,88),
 ('a0000000-0000-4000-8000-000000000002'::uuid,'Lin Mei-Hua',true,'Short-term room for exchange semester','Furnished room available for one semester (min. 4 months), designed for exchange students. Bedding, towels and kitchen utensils provided , just bring your suitcase.','room',9000,9000,true,'Xinzhuang','No. 45 Lane 120, Zhongzheng Rd, Xinzhuang',550,25.0362,121.4359,1,1,4.5,true,true,'any',array['Wi-Fi','Air conditioning','Washing machine','Bedding included','Desk'],current_date,4,pg_temp.ph('photo-1617104678098-de229db51175','photo-1522708323590-d24dbb6b0267'),'approved',null,133),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'Penthouse studio with rooftop view','Top-floor studio with a private rooftop terrace and city views. Recently refurbished, quiet street, 12 minutes walk to campus.','studio',15500,31000,false,'Taishan','No. 3 Wenhua Rd, Taishan',1800,25.0420,121.4270,1,1,9.0,true,true,'any',array['Wi-Fi','Air conditioning','Private bathroom','Kitchenette','Rooftop','Fridge'],current_date+5,6,pg_temp.ph('photo-1501183638710-841dd1904471','photo-1560448204-e02f11c3d0e2'),'pending',null,0),
 ('a0000000-0000-4000-8000-000000000003'::uuid,'David Chen',false,'Cheap room, cash only, no contract','Room available now. Cash only.','room',4500,0,false,'Xinzhuang','Xinzhuang',3000,null,null,1,1,null,false,false,'any',array[]::text[],current_date,1,array[]::text[],'pending',null,0)
) l(landlord_id,landlord_name,landlord_verified,title,description,type,price,deposit,utilities_included,district,address,distance_m,lat,lng,bedrooms,bathrooms,size_ping,furnished,english_friendly,gender_pref,amenities,available_from,min_lease_months,photos,status,admin_note,views);

update public.listings set reviewed_at = created_at + interval '1 day' where status='approved';
update public.listings set reviewed_by = null where status='pending';

-- viewings
insert into public.viewings(listing_id,student_id,landlord_id,preferred_at,move_in,message,status,landlord_reply,confirmed_at,created_at)
select l.id, v.sid, l.landlord_id, v.pref, v.mi, v.msg, v.st, v.reply, case when v.st in ('accepted','completed') then v.pref end, now()-v.ago
from (values
 ('Sunny private room, 5 min walk to Fu Jen Gate','a0000000-0000-4000-8000-000000000005'::uuid, now()+interval '2 days 3 hours', current_date+30, 'Hi! I am a master student in Information Science. Could I visit on Wednesday afternoon?','accepted','See you there! Ring the bell at 4F.', interval '3 days'),
 ('Modern studio with balcony near MRT Fu Jen University','a0000000-0000-4000-8000-000000000005'::uuid, now()-interval '5 days', current_date+10, 'Is the balcony private?','completed','Yes, it is private.', interval '9 days'),
 ('2-bedroom apartment for friends, Taishan','a0000000-0000-4000-8000-000000000005'::uuid, now()+interval '4 days', current_date+20, 'Looking for a flat with a friend from my program.','pending',null, interval '1 day'),
 ('Budget room close to the night market','a0000000-0000-4000-8000-000000000004'::uuid, now()+interval '1 day', current_date+14, 'Hello, I would like to see the room this week.','declined','Sorry, the room was just rented.', interval '6 days'),
 ('Renovated room with private bathroom','a0000000-0000-4000-8000-000000000005'::uuid, now()+interval '6 days', current_date+40, 'Can I see it on the weekend?','pending',null, interval '5 hours')
) v(title,sid,pref,mi,msg,st,reply,ago)
join public.listings l on l.title=v.title
;

insert into public.favorites(student_id,listing_id)
select 'a0000000-0000-4000-8000-000000000004', id from public.listings where title in ('Quiet studio overlooking the park','Short-term room for exchange semester');

insert into public.activity_log(actor_id,actor_name,action,target,details,created_at)
values (null,'System','seed.loaded','Demo data','12 listings, 5 viewings, 5 users',now());

select set_config('app.sys','',false);
